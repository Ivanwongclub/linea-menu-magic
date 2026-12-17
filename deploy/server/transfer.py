"""Transfer the pinned 78-model baseline without cloning auth or design data."""
import base64
import getpass
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile
from urllib.request import build_opener, HTTPRedirectHandler
from urllib.parse import urlsplit

from detect import DISPLAY
from release import check_display, output, require, run, sha

HASH = r'[0-9a-f]{64}'
MAX = 4*1024**3


def metadata(site):
    sql = """SET TRANSACTION READ ONLY;
    select json_build_object(
    'catalogue',(select json_build_object('digest',digest,'cards',cards)
                 from public.artwork_catalogues order by created_at desc limit 1),
    'intakes',(select json_agg(json_build_object('fingerprint',fingerprint,'sku',sku,'files',files)
                 order by fingerprint) from public.artwork_intakes where product_id is null),
    'reviews',(select count(*) from public.artwork_reviews))"""
    data = json.loads(site.sql(sql))
    require(data.pop('reviews')==0,'Private reviews require separate reconciliation')
    return data


def export(site, work, target):
    require(site.digest==DISPLAY and not target.exists(),'Check release or export location')
    data = metadata(site)
    (work/'metadata.json').write_text(json.dumps(data))
    run('docker','cp',site.web+':/usr/share/nginx/html/display',str(work/'display'))
    chunks = check_display(work/'display',DISPLAY)
    storage = Path(output('docker','inspect','-f',
        '{{range .Mounts}}{{if eq .Destination "/var/lib/storage"}}{{.Source}}{{end}}{{end}}',
        site.name+'-storage-1'))
    require(storage.is_absolute(),'Expected filesystem storage')
    paths = {}
    for base in [storage/'stub/stub/artwork-originals/sha256',*site.home.parent.glob(site.name+'-private-*')]:
        for f in base.rglob('*'):
            if f.is_file() and not f.is_symlink():
                key = f.name if re.fullmatch(HASH,f.name) else f.parent.name
                if re.fullmatch(HASH,key):
                    paths.setdefault(key,[]).append(f)
    with tarfile.open(target,'x:') as tar:
        for f in ['metadata.json','display/index.json']+['display/'+h+'.gz' for h in sorted(chunks)]:
            require((work/f).is_file() and not (work/f).is_symlink(),'Invalid display file')
            tar.add(work/f,arcname=f,recursive=False)
        for card in data['catalogue']['cards']:
            h = card['sha']
            src = next((p for p in paths.get(h,[]) if p.stat().st_size==card['bytes'] and sha(p)==h),None)
            require(src is not None,'Missing or damaged private original')
            tar.add(src,arcname='originals/'+h,recursive=False)
    return sha(target)


def validate(base):
    chunks = check_display(base/'display',DISPLAY)
    expected = {'index.json'} | {h+'.gz' for h in chunks}
    require({p.name for p in (base/'display').iterdir()}==expected,'Unexpected display objects')
    rows = json.loads((base/'display/index.json').read_bytes())
    data = json.loads((base/'metadata.json').read_bytes())
    cards = data['catalogue']['cards']
    keys = {c['sha'] for c in cards}
    require(len(cards)==len(keys)==78 and {r['key'] for r in rows}=={hashlib.sha256(h.encode()).hexdigest()[:16] for h in keys},
            'Public and private keys do not match')
    require(all(re.fullmatch(HASH,h) for h in keys),'Invalid digest')
    require(keys=={p.name for p in (base/'originals').iterdir()},'Unexpected original set')
    size = 0
    for c in cards:
        h = c['sha']
        path = base/'originals'/h
        require(re.fullmatch(HASH,h) and not path.is_symlink() and path.stat().st_size==c['bytes']
                and sha(path)==h,'Original checksum mismatch')
        size += c['bytes']
    entries = data['intakes']
    indexed = {i['files'][0]['sha'] for i in entries}
    require(len({i['fingerprint'] for i in entries})==68,'Duplicate intake fingerprint')
    require(len(indexed)==len(entries)==68 and indexed<=keys and all(len(i['files'])==1 for i in entries)
            and size==1390138637,'Intake or byte count mismatch')
    print('Private originals verified:',len(keys),'bytes:',size,'CMS:',len(indexed),'vault:',len(keys-indexed))
    return data


def unpack(source, digest, dest):
    require(re.fullmatch(HASH,digest) and source.stat().st_size<=MAX and sha(source)==digest,
            'Archive checksum mismatch')
    require(not dest.exists(),'Staging already exists, verify it instead')
    with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
        base = Path(temp)/'incoming'
        for name in ['display','originals']:
            (base/name).mkdir(parents=True)
        total = 0
        with tarfile.open(source,'r:') as tar:
            for member in tar:
                total += member.size
                require(member.type in [tarfile.REGTYPE,tarfile.AREGTYPE] and not member.sparse and
                        total<=MAX and 0<member.size<=512*1024**2 and
                        re.fullmatch(r'metadata\.json|display/index\.json|display/'+HASH+r'\.gz|originals/'+HASH,member.name),
                        'Unexpected archive member')
                with tar.extractfile(member) as src, (base/member.name).open('xb') as dst:
                    shutil.copyfileobj(src,dst,1024**2)
        validate(base)
        # Only the fixed public display directory may enter the frontend image.
        (base/'display').chmod(0o755)
        for p in (base/'display').iterdir():
            p.chmod(0o644)
        base.rename(dest)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args):
        raise ValueError('Redirect refused')


def receive(dest, local=None):
    digest = input('Approved archive SHA-256: ').strip()
    require(re.fullmatch(HASH,digest),'Expected full checksum')
    if local:
        return unpack(Path(local),digest,dest)
    url = getpass.getpass('Private short-lived HTTPS URL (hidden): ')
    parts = urlsplit(url)
    require(parts.scheme=='https' and parts.hostname and not parts.username and not parts.fragment,
            'Expected signed HTTPS URL')
    with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
        source = Path(temp)/'download'
        try:
            with build_opener(NoRedirect).open(url,timeout=120) as response, source.open('xb') as dst:
                while block := response.read(1024**2):
                    require(dst.tell()+len(block)<=MAX,'Archive exceeds limit')
                    dst.write(block)
        except Exception:
            raise RuntimeError('Download failed. Check signed URL, expiry and disk.') from None
        unpack(source,digest,dest)


def imports(data, trial):
    payload = base64.b64encode(json.dumps(data).encode()).decode()
    # Trial inserts use temporary copies of the real constraints and never commit.
    start = """SET LOCAL ROLE postgres;
    SET LOCAL lock_timeout='5s';
    SAVEPOINT rehearsal;
    """
    if trial:
        start += """CREATE TEMP TABLE cat (LIKE public.artwork_catalogues INCLUDING ALL);
        CREATE TEMP TABLE intake (LIKE public.artwork_intakes INCLUDING ALL);
        """
    else:
        start += """LOCK TABLE public.artwork_catalogues IN SHARE ROW EXCLUSIVE MODE;
        ALTER TABLE public.artwork_intakes DISABLE TRIGGER queue_artwork;
        """
    cat, intake = ('cat','intake') if trial else ('public.artwork_catalogues','public.artwork_intakes')
    return start+f"""
    DO $body$
    DECLARE
        data jsonb := convert_from(decode('{payload}','base64'),'UTF8')::jsonb;
        actor uuid;
        c jsonb := data->'catalogue';
        i jsonb;
    BEGIN
        SELECT user_id INTO STRICT actor FROM public.artwork_operators;
        IF EXISTS (SELECT FROM {cat} WHERE digest<>c->>'digest' OR cards<>c->'cards')
        THEN RAISE EXCEPTION 'Existing catalogue differs'; END IF;
        INSERT INTO {cat}(digest,cards,created_by) VALUES (c->>'digest',c->'cards',actor)
        ON CONFLICT DO NOTHING;
        FOR i IN SELECT value FROM jsonb_array_elements(data->'intakes') LOOP
            IF EXISTS (SELECT FROM {intake} WHERE files->0->>'sha'=i->'files'->0->>'sha'
                        AND fingerprint<>i->>'fingerprint')
            THEN RAISE EXCEPTION 'Intake collision'; END IF;
            INSERT INTO {intake}(fingerprint,sku,files,created_by)
            VALUES (i->>'fingerprint',i->>'sku',i->'files',actor) ON CONFLICT DO NOTHING;
            IF NOT EXISTS (SELECT FROM {intake} WHERE fingerprint=i->>'fingerprint'
                       AND sku=i->>'sku' AND files=i->'files')
            THEN RAISE EXCEPTION 'Intake mismatch'; END IF;
        END LOOP;
    END $body$;
    """+('ROLLBACK TO SAVEPOINT rehearsal;' if trial else
         'ALTER TABLE public.artwork_intakes ENABLE TRIGGER queue_artwork;')


# Credentials remain inside the storage container. Never upsert a private object.
OBJECT = """
const h=process.argv[1], url='http://127.0.0.1:5000/object/';
const headers={Authorization:'Bearer '+process.env.SERVICE_KEY};
const path='artwork-originals/sha256/'+h;
(async()=>{
 if(process.argv[2]==='add'){
  const r=await fetch(url+path,{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream'},
    body:require('fs').readFileSync(0),redirect:'error'});
  if(!r.ok) throw Error('Upload failed');
 }
 const r=await fetch(url+'authenticated/'+path,{headers,redirect:'error'});
 if(!r.ok || require('crypto').createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex')!==h)
   throw Error('Readback failed');
})().catch(()=>process.exit(1))
"""


def apply(site, base, trial=False):
    data = validate(base)
    site.idle()
    site.sql(imports(data,True))
    require(site.sql("select count(*) from storage.buckets where id='artwork-originals' and public=false")=='1',
            'Private bucket required')
    existing = set(site.sql("select name from storage.objects where bucket_id='artwork-originals'").splitlines())
    before = site.inventory().splitlines()[:2]
    for item in data['intakes']:
        h = item['files'][0]['sha']
        mode = 'check' if 'sha256/'+h in existing else 'add'
        require(not trial or mode=='check','Missing source Storage object')
        with (base/'originals'/h).open('rb') as src:
            subprocess.run(['docker','exec','-i',site.name+'-storage-1','node','-e',OBJECT,h,mode],
                           stdin=src if mode=='add' else subprocess.DEVNULL,check=True,timeout=180)
    if not trial:
        site.sql(imports(data,False))
    require(before==site.inventory().splitlines()[:2],'Designs changed, investigate concurrent edits')
    print('68 private readbacks and catalogue verified. Designs unchanged. Keep private vault.')
