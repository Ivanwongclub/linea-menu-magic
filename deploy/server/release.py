"""Single-host release manager. Run only from an approved source tree."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, urlopen

from migration import CHECK, ROOT, plan


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def run(*args, data=None, capture=False):
    r = subprocess.run(args, input=data, text=True, check=True,
                       stdout=subprocess.PIPE if capture else None)
    return r.stdout.strip() if capture else None


def output(*args, **kw):
    return run(*args, **kw, capture=True)


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda:stream.read(1024*1024), b''):
            digest.update(block)
    return digest.hexdigest()


def save(path, text):
    with tempfile.NamedTemporaryFile(dir=path.parent, mode='w', delete=False) as tmp:
        tmp.write(text)
        tmp.flush()
        os.fsync(tmp.fileno())
    if path.exists():
        shutil.copystat(path, tmp.name)
        os.chown(tmp.name, path.stat().st_uid, path.stat().st_gid)
    os.replace(tmp.name, path)


def check_display(base, digest):
    index = base/'index.json'
    require(sha(index) == digest, 'Unexpected display manifest')
    rows = json.loads(index.read_bytes())
    hashes = set()
    for row in rows:
        require(re.fullmatch('[0-9]{3}', row['id']) and
                sum(row['layers']) == row['faces'] > 0 and row['chunks'], 'Invalid layer ranges')
        for item in row['chunks']:
            require(re.fullmatch('[a-f0-9]{64}', item), 'Bad chunk ID')
            hashes.add(item)
        for code in range(1, 11):
            require((ROOT/'public/artwork-cards'/f"{row['id']}-{code:02d}.webp").stat().st_size > 0,
                    'Missing thumbnail')
    require(len(rows) == len({r['key'] for r in rows}) == len({r['id'] for r in rows}) == 78,
            'Expected the approved 78-model catalogue')
    for item in hashes:
        require(sha(base/(item+'.gz')) == item, 'Display checksum failed')
    print(f'Catalogue OK: 78 models, {len(hashes)} chunks, 780 cards')
    return hashes


def fetch(url, key=None, data=None):
    headers = {'apikey':key, 'Content-Type':'application/json'} if key else {}
    with urlopen(Request(url, headers=headers, data=data), timeout=15) as response:
        require(response.geturl() == url, 'Unexpected redirect')
        return response.read()


class Site:
    def __init__(self, cfg):
        self.home = Path(cfg['runtime']).resolve(strict=True)
        self.name = cfg['project']
        self.url = cfg['url']
        self.digest = cfg['display_sha256']
        self.baseline = cfg['baseline']
        require(re.fullmatch('[a-z0-9][a-z0-9_-]*', self.name) and
                re.fullmatch(r'https://[a-zA-Z0-9.-]+', self.url) and
                re.fullmatch('[0-9a-f]{64}', self.digest), 'Invalid site configuration')
        self.web = self.name+'-frontend-1'
        self.worker = self.name+'-artwork'
        self.db = self.name+'-db-1'
        self.compose = self.home/'compose.yaml'
        self.jwt = self.home/'.artwork-queue/worker.jwt'
        self.state = self.home/'.winc-release'
        self.state.mkdir(mode=0o700, exist_ok=True)
        self.pending = self.state/'pending.json'
        self.staged = self.state/'artwork/display'
        self.last = self.state/'previous.json'
        self.lock = (self.state/'lock').open('a')
        fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        self.dc = ['docker','compose','-p',self.name,'--env-file',str(self.home/'deploy/compose.env'),
                   '-f',str(self.compose)]
        os.chdir(self.home)

    def sql(self, script):
        return output('docker','exec','-i',self.db,'psql','-X','-qAt','-U','supabase_admin',
                      '-d','postgres','-v','ON_ERROR_STOP=1','-1','-f','-',data=script)

    def inventory(self):
        # Keep all customer content inside PostgreSQL. Only digests leave the database.
        return self.sql("""SET TRANSACTION READ ONLY;
        SELECT count(*),md5(string_agg(md5(d::text),'' ORDER BY id)) FROM public.designs d;
        SELECT count(*),md5(string_agg(md5(v::text),'' ORDER BY md5(v::text))) FROM public.design_versions v;
        SELECT count(*),md5(string_agg(name,'' ORDER BY name)) FROM storage.objects WHERE bucket_id='artwork-originals';
        """)

    def inspect(self, name, field):
        return output('docker','inspect','-f','{{'+field+'}}',name)

    def current(self):
        existing = output('docker','ps','-a','--format','{{.Names}}').splitlines()
        worker = self.inspect(self.worker,'.Image') if self.worker in existing else None
        return dict(web=self.inspect(self.web,'.Image'), worker=worker)

    def check(self):
        run(*self.dc,'config','--quiet')
        require(output(*self.dc,'ps','-q','frontend') == self.inspect(self.web,'.Id'), 'Compose target mismatch')
        require(output(*self.dc,'ps','-q','db') == self.inspect(self.db,'.Id'), 'DB target mismatch')
        require(self.jwt.is_file(), 'Provision scoped worker JWT first')
        if self.staged.exists():
            check_display(self.staged,self.digest)
        else:
            require(output('docker','exec',self.web,'sha256sum','/usr/share/nginx/html/display/index.json').split()[0] == self.digest,
                    'Run bash migrate-artwork.sh first')
        require(shutil.disk_usage(self.home).free > 4*1024**3, 'Insufficient build space')
        require(not self.compose.is_symlink(), 'Use regular compose.yaml')
        print('Target', self.name, self.url, 'previous images', self.current())
        self.migrations = plan(self.baseline)
        # Bootstrap only the operator-approved, pinned display on first install.
        if os.environ.get('WINC_LINK_HOUSE_SHA256') == self.digest:
            with tempfile.TemporaryDirectory(dir=self.state) as temp:
                index = Path(temp)/'index.json'
                if self.staged.exists():
                    shutil.copyfile(self.staged/'index.json',index)
                else:
                    run('docker','cp',self.web+':/usr/share/nginx/html/display/index.json',str(index))
                require(sha(index)==self.digest, 'Display changed before linking')
                link = output(sys.executable,'-B',str(ROOT/'scripts/link-house-artwork.py'),str(index))
                require(link.startswith('begin;') and link.endswith('commit;'), 'Unexpected link transaction')
                self.migrations += '\n'+link[6:-7]
        self.migrations += "\nDO $$ BEGIN IF NOT EXISTS (SELECT FROM public.catalogue_models) THEN RAISE EXCEPTION 'Empty catalogue. Review the display and set WINC_LINK_HOUSE_SHA256 for the initial House import'; END IF; END $$;\n"
        self.sql('SAVEPOINT rehearsal;\n'+self.migrations+'\nROLLBACK TO SAVEPOINT rehearsal;')
        print('SQL dry run passed')

    def build(self, work):
        app = work/'app'
        app.mkdir()
        for f in ('src','public','deploy/artwork','docs/project','package.json','package-lock.json',
                  'tsconfig.json','tsconfig.node.json','tsconfig.app.json','vite.config.ts',
                  'tailwind.config.ts','postcss.config.js','index.html'):
            src = ROOT/f
            if src.is_dir():
                shutil.copytree(src, app/f, ignore=shutil.ignore_patterns('.env*','*.pem','*.jwt'))
            else:
                shutil.copyfile(src,app/f)
        require(not (app/'public/display').exists(), 'Unexpected display in source')
        run('docker','run','--rm','--memory=3g','--cpus=1.5','-v',str(app)+':/app',
            '-w','/app','node:24-alpine','sh','-ec',
            'npm ci --no-audit --no-fund && node deploy/artwork/build.mjs && npm run build')
        dist = work/'web/dist'
        dist.parent.mkdir()
        (app/'dist').rename(dist)
        shutil.copytree(ROOT/'deploy/frontend',work/'web/deploy/frontend')
        dest = dist/'display'
        if self.staged.exists():
            shutil.copytree(self.staged,dest,symlinks=True)
        else:
            run('docker','cp',self.web+':/usr/share/nginx/html/display',str(dest))
        chunks = check_display(dest,self.digest)
        allowed = {'index.json'} | {h+'.gz' for h in chunks}
        require(not dest.is_symlink() and all(p.name in allowed and p.is_file() and not p.is_symlink()
                for p in dest.iterdir()), 'Unexpected display files')
        queue = work/'queue'
        queue.mkdir()
        for src,name in [(app/'worker.mjs','worker.mjs'),(app/'public/fonts/poppins-semibold.typeface.json','font.json'),
                         (ROOT/'deploy/artwork/Dockerfile','Dockerfile')]:
            shutil.copyfile(src,queue/name)
            (queue/name).chmod(0o644)
        images = {}
        for key,folder,dockerfile in [('worker',queue,'Dockerfile'),('web',dist.parent,'deploy/frontend/Dockerfile')]:
            run('docker','build','-f',str(folder/dockerfile),'--iidfile',str(work/(key+'.iid')),str(folder))
            images[key] = output('docker','image','inspect','-f','{{.Id}}',
                                 (work/(key+'.iid')).read_text().strip())
        return images

    def snapshot(self):
        tmp = self.state/'schema.tmp'
        try:
            with tmp.open('wb') as out:
                subprocess.run(['docker','exec',self.db,'pg_dump','-U','supabase_admin','-d','postgres',
                                '--schema-only','-Fc'],stdout=out,check=True)
            with tmp.open('rb') as src:
                subprocess.run(['docker','exec','-i',self.db,'pg_restore','-l'],stdin=src,
                               stdout=subprocess.DEVNULL,check=True)
            tmp.replace(self.state/'schema.dump')
        finally:
            tmp.unlink(missing_ok=True)

    def activate(self, images):
        for key,iid in images.items():
            if iid:
                require(re.fullmatch('sha256:[a-f0-9]{64}',iid),'Invalid image ID')
                run('docker','image','inspect',iid,'-f','{{.Id}}')
                run('docker','tag',iid,self.tag(key,iid))
        text = self.compose.read_text()
        new,n = re.subn(r'(?m)(^  frontend:\s*\n    image: )[^\n]+',
                        lambda m:m[1]+self.tag('web',images['web']),text)
        require(n==1,'Expected a single frontend image entry')
        if new != text:
            save(self.compose,new)
        run(*self.dc,'up','-d','--no-deps','--no-build','--pull','never','--wait',
            '--wait-timeout','120','frontend')
        worker = self.current()['worker']
        if worker and worker == images['worker'] and self.inspect(self.worker,'.State.Running')=='true':
            return
        if worker:
            self.idle()
            run('docker','stop','-t','30',self.worker)
            run('docker','rm',self.worker)
        if images['worker']:
            run('docker','run','-d','--name',self.worker,'--restart','unless-stopped',
                '--network',self.name+'_default','--memory','2g','--cpus','1',
                '--cap-drop=ALL','--security-opt','no-new-privileges','--read-only',
                '--tmpfs','/tmp:size=1m,mode=1777','-v',str(self.jwt)+':/run/worker.jwt:ro',
                self.tag('worker',images['worker']))

    def tag(self, name, iid):
        return self.name+'-'+name+':'+iid[7:23]

    def verify(self, expected):
        require(self.current()==expected,'Running image mismatch')
        require(fetch(self.url+'/healthz').strip()==b'ok','Frontend health failed')
        if expected['worker'] or not self.staged.exists():
            index = output('docker','exec',self.web,'sha256sum','/usr/share/nginx/html/display/index.json').split()[0]
            require(index==self.digest,'Display changed')
        html = fetch(self.url+'/')
        require(hashlib.sha256(html).hexdigest()==output('docker','exec',self.web,'sha256sum',
                '/usr/share/nginx/html/index.html').split()[0], 'Origin mismatch')
        for route in ('/admin/products','/designer-studio/trim-library','/designer-studio/editor/new?artwork=072'):
            require(fetch(self.url+route)==html,'SPA route failed')
        if expected['worker']:
            config = json.loads(fetch(self.url+'/runtime-config.js').decode().split('=',1)[1].strip().rstrip(';'))
            require(config['supabaseUrl'].rstrip('/') == self.url, 'API origin mismatch')
            key = config['supabasePublishableKey']
            require(key and fetch(self.url+'/auth/v1/health', key), 'Auth health failed')
            rpc = self.url+'/rest/v1/rpc/'
            require(isinstance(json.loads(fetch(rpc+'editor_surfaces',key,b'{}')),list), 'Catalogue API failed')
            require(json.loads(fetch(rpc+'artwork_access',key,b'{}')) is False, 'Anonymous artwork access')
            print('Auth, catalogue API and private access checks passed')
            self.sql(CHECK)
            require(self.inspect(self.worker,'.State.Running')=='true','Worker stopped')
            if self.inspect(self.worker,'json .Config.Healthcheck') != 'null':
                for _ in range(20):
                    if self.inspect(self.worker,'.State.Health.Status')=='healthy':
                        break
                    time.sleep(2)
                else:
                    raise RuntimeError('Worker failed authenticated queue poll')
        print('Verified HTTPS, SPA, manifest and running services')

    def idle(self):
        require(self.sql("SELECT count(*) FROM public.artwork_jobs WHERE state IN ('working','queued');")=='0',
                'Queue busy, wait for uploads to finish')

    def execute(self, action):
        if action=='rollback':
            journal = self.pending if self.pending.exists() else self.last
            old = json.loads(journal.read_text())
            self.idle()
            self.activate(old)
            self.verify(old)
            journal.unlink()
            print('Rollback verified')
            return
        require(not self.pending.exists(),'Interrupted deployment. Run bash deploy.sh rollback')
        if action=='verify':
            active = self.current()
            require(active['worker'], 'Missing worker')
            self.verify(active)
            return
        self.check()
        if action=='check':
            return
        old = self.current()
        with tempfile.TemporaryDirectory(dir=self.state) as temp:
            new = self.build(Path(temp))
        # Pin both images before replacing any container, including the initial legacy tags.
        for key,iid in old.items():
            if iid:
                run('docker','tag',iid,self.tag(key,iid))
        before = self.inventory()
        self.snapshot()
        self.sql(self.migrations)
        print('SQL committed, migration ledger checked')
        self.idle()
        require(before == self.inventory(), 'Inventory changed during SQL, inspect before switching')
        require(old == self.current(), 'Concurrent service change')
        save(self.pending,json.dumps(old))
        try:
            self.activate(new)
            self.verify(new)
            require(before == self.inventory(),'Data inventory changed. Check concurrent edits')
        except BaseException:
            print('Verification failed, restoring pinned images')
            self.activate(old)
            self.verify(old)
            self.pending.unlink()
            raise
        if old != new:
            self.pending.replace(self.last)
        else:
            self.pending.unlink()
        print('Deployment verified, private object and design fingerprints unchanged')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['detect','deploy','check','verify','rollback'],nargs='?',default='deploy')
    args=parser.parse_args()
    from detect import config, detect
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    try:
        if args.action=='detect':
            detected = detect()
            print('SQL baseline',detected['baseline'])
        else:
            Site(config()).execute(args.action)
    except (RuntimeError,OSError,subprocess.CalledProcessError,KeyError,ValueError) as error:
        sys.exit('Deployment stopped: '+str(error))
