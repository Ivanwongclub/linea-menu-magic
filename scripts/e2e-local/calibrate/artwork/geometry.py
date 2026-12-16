"""Build anonymous, losslessly compressed display chunks from a verified private inventory.
Usage: python3 geometry.py inventory.json archive.zip shells.so output-directory
Keep output outside source control. Only publish the display directory with owner consent.
"""
import ctypes as ct, gzip, hashlib, io, json, struct, sys, zipfile
from pathlib import Path
import numpy as np

def glb(b):
    length = struct.unpack_from('<I', b, 12)[0]
    j = json.loads(b[20:20+length])
    assert not j.get('skins') and not j.get('animations')
    def read(k):
        a = j['accessors'][k]
        v = j['bufferViews'][a['bufferView']]
        assert not a.get('sparse') and not v.get('buffer') and not a.get('normalized')
        width = {'VEC3':3, 'SCALAR':1}[a['type']]
        dtype = np.dtype({5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']])
        offset = 28 + length + v.get('byteOffset',0) + a.get('byteOffset',0)
        return np.ndarray((a['count'],width),dtype,b,offset,
                          (v.get('byteStride',width*dtype.itemsize),dtype.itemsize))
    def node(i, parent):
        a = j['nodes'][i]
        x,y,z,w = a.get('rotation',[0,0,0,1])
        r = np.eye(4)
        r[:3,:3] = np.array([[1-2*y*y-2*z*z,2*x*y-2*w*z,2*x*z+2*w*y],
                             [2*x*y+2*w*z,1-2*x*x-2*z*z,2*y*z-2*w*x],
                             [2*x*z-2*w*y,2*y*z+2*w*x,1-2*x*x-2*y*y]])*a.get('scale',[1]*3)
        r[:3,3] = a.get('translation',[0]*3)
        m = parent @ np.array(a.get('matrix',r.T)).reshape(4,4).T
        if 'mesh' in a:
            inv = np.linalg.inv(m[:3,:3])
            for p in j['meshes'][a['mesh']]['primitives']:
                assert p.get('mode',4)==4 and not p.get('targets')
                f = read(p['indices']).reshape(-1,3)
                if np.linalg.det(inv)<0:
                    f = f[:,::-1]
                pos = read(p['attributes']['POSITION']) @ m[:3,:3].T + m[:3,3]
                normals = read(p['attributes']['NORMAL']) @ inv
                yield i, np.column_stack((pos[f].reshape(-1,9),normals[f].reshape(-1,9)))
        for child in a.get('children',[]):
            yield from node(child,m)
    for i in j['scenes'][j.get('scene',0)]['nodes']:
        yield from node(i,np.eye(4))

def obj(b):
    v,n,f = [],[],[]
    group = 0
    for line in b.replace(b'\\\r\n',b' ').replace(b'\\\n',b' ').splitlines():
        p = line.split()
        if p[:1]==[b'v']: v.append(list(map(float,p[1:4])))
        if p[:1]==[b'vn']: n.append(list(map(float,p[1:4])))
        if p[:1] in ([b'g'],[b'o']):
            if f: yield group,np.array(f)
            group += 1
            f = []
        if p[:1]==[b'f']:
            ix = [list(map(int,(s.split(b'/')[0],s.split(b'/')[-1]))) for s in p[1:]]
            for k in range(2,len(ix)):
                tri = [ix[0],ix[k-1],ix[k]]
                assert all(i>0 and j>0 for i,j in tri)
                f.append(sum([v[i-1] for i,j in tri]+[n[j-1] for i,j in tri],[]))
    if f: yield group,np.array(f)

def build(c,b,index):
    assert hashlib.sha256(b).hexdigest()==c['sha'] and len(b)==c['bytes']
    kind = c['paths'][0].split('.')[-1].lower()
    warning = 0
    groups = []
    if kind=='stl':
        count,tail = divmod(len(b)-84,50)
        assert not tail
        warning = struct.unpack_from('<I',b,80)[0]-count
        labels = np.empty(count,'i')
        label(b,count,ct.c_void_p(labels.ctypes.data))
        order = np.argsort(labels,kind='stable')
        ends = np.flatnonzero(np.diff(labels[order])).tolist()
        sizes = np.diff([0]+[x+1 for x in ends]+[count]).tolist()
        data = np.ndarray((count,12),'<f',b,84,(50,4))
    else:
        layers,sizes = [],[]
        for parent,part in {'obj':obj,'glb':glb}[kind](b):
            layers.append(part)
            sizes.append(len(part))
            groups.append(parent)
        data = np.concatenate(layers).astype('<f')
    assert len(data)==sum(sizes)==c['faces'] and min(sizes)>0
    chunks, valid = [], []
    for start in range(0,len(data),160000):
        stop = start+160000
        block = data[order[start:stop]][:, [3,4,5,6,7,8,9,10,11,0,1,2]] if kind=='stl' else data[start:stop]
        assert np.isfinite(block).all()
        u,v,w = block[:,:9].reshape(-1,3,3).astype('d').transpose(1,0,2)
        valid.append(np.any(np.cross(u-v,u-w)!=0,axis=1))
        raw = block.tobytes()
        blob = gzip.compress(raw,compresslevel=2,mtime=0)
        assert gzip.decompress(blob)==raw
        name = hashlib.sha256(blob).hexdigest()
        (dest/(name+'.gz')).write_bytes(blob)
        chunks.append(name)
    print(index,kind,len(data),len(sizes),warning,flush=True)
    areas = np.add.reduceat(np.concatenate(valid),np.cumsum([0]+sizes[:-1]))
    return dict(points=np.flatnonzero(areas==0).tolist(),id=str(index).zfill(3),key=hashlib.sha256(c['sha'].encode()).hexdigest()[:16],category=c['category'],kind=kind,missing=warning,
                layers=sizes,parents=groups,chunks=chunks,faces=len(data))

if __name__=='__main__':
    inventory,archive,library,folder = sys.argv[1:]
    label = ct.CDLL(str(Path(library).resolve())).shells
    label.argtypes = [ct.c_char_p,ct.c_int,ct.c_void_p]
    label.restype = None
    dest = Path(folder)/'display'
    dest.mkdir(parents=True,exist_ok=True)
    z = zipfile.ZipFile(archive)
    nested = zipfile.ZipFile(io.BytesIO(z.read('测试.zip')))
    models = []
    for i,c in enumerate(json.loads(Path(inventory).read_text()),1):
        p = c['paths'][0]
        models.append(build(c,nested.read(p.split('/',1)[1]) if p.startswith('测试.zip/') else z.read(p),i))
    (dest/'index.json').write_text(json.dumps(models,ensure_ascii=False,separators=(',',':')))
