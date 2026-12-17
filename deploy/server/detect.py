"""Detect one compatible site. Never print container environment variables."""
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess

from migration import BASELINE, ROOT

DISPLAY = '66eb2faddd30f4037b86f6af4979d05d304eda2c0c3f751eb85e5c3a115553fa'


def query(*argv):
    return subprocess.check_output(['docker', *argv], text=True).strip()


def select_project(names, chosen):
    candidates = {n.removesuffix('-frontend-1') for n in names if n.endswith('-frontend-1')}
    if chosen:
        candidates &= {chosen}
    if len(candidates) != 1:
        raise RuntimeError('Expected one frontend. Set WINC_PROJECT to the intended Compose project.')
    return candidates.pop()


def detect():
    print('Host', platform.system(), platform.release(), platform.machine())
    print('Docker', query('version','-f','{{.Server.Version}}'), 'Compose',query('compose','version','--short'))
    names = query('ps','--filter','label=com.docker.compose.service=frontend','--format','{{.Names}}').splitlines()
    name = select_project(names, os.getenv('WINC_PROJECT'))
    if not re.fullmatch('[a-z0-9][a-z0-9_-]*',name):
        raise RuntimeError('Unsupported project name')
    web = name+'-frontend-1'
    labels = json.loads(query('inspect','-f','{{json .Config.Labels}}',web))
    home = Path(labels['com.docker.compose.project.working_dir']).resolve(strict=True)
    if labels['com.docker.compose.project'] != name or not (home/'compose.yaml').is_file():
        raise RuntimeError('Unexpected Compose layout')
    url = query('exec',web,'printenv','WINCYC_SUPABASE_URL').rstrip('/')
    if not re.fullmatch(r'https://[a-zA-Z0-9.-]+',url):
        raise RuntimeError('Expected same-origin HTTPS')
    services = set(query('ps','--filter','label=com.docker.compose.project='+name,
                         '--format','{{.Names}}').splitlines())
    if not all(name+'-'+service+'-1' in services for service in ['db','storage','rest']):
        raise RuntimeError('Missing self-hosted Supabase containers')
    db = name+'-db-1'
    def sql(statement):
        return query('exec',db,'psql','-XAtq','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1',
                     '-c','SET TRANSACTION READ ONLY; '+statement)
    tables = []
    for filename in BASELINE:
        source = (ROOT/'supabase/migrations'/(filename+'.sql')).read_text()
        tables.extend(re.findall(r'(?im)^create table public\.([a-z_]+)',source))
    present = int(sql("select count(*) from pg_tables where schemaname='public' and tablename in ("+
                      ','.join("'"+t+"'" for t in tables)+")"))
    print('Site',name,home,url,'free GiB',shutil.disk_usage(home).free//2**30)
    print('PostgreSQL',sql('show server_version'),'artwork tables',present,'/',len(tables),
          'designs',sql('select count(*) from public.designs'))
    print('Nginx',query('exec',web,'sh','-c','command -v nginx || echo unknown'),
          'Caddy binary on host',bool(shutil.which('caddy')),
          'worker running', name+'-artwork' in query('ps','--format','{{.Names}}').splitlines(),
          'worker credential present',(home/'.artwork-queue/worker.jwt').is_file())
    if present not in (0,len(tables)):
        raise RuntimeError('Partial migration, refusing automatic adoption')
    if present and sql("select to_regclass('winc_deploy.history') is not null")!='t':
        raise RuntimeError('Untracked schema. Audit before adopting with explicit deploy.local.json.')
    if present:
        if int(sql("select count(*) from winc_deploy.history where name in ("+
                   ','.join("'"+n+"'" for n in BASELINE)+")")) != len(BASELINE):
            raise RuntimeError('Incomplete deployment history')
    return dict(runtime=str(home),project=name,url=url,display_sha256=DISPLAY,
                baseline='existing' if present else 'pre-artwork')


def config():
    path = Path(os.environ.get('WINC_SITE', ROOT/'deploy.local.json'))
    if path.is_file() or 'WINC_SITE' in os.environ:
        return json.loads(path.read_text())
    return detect()
