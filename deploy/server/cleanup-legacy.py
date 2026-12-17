import argparse
import json
from pathlib import Path
import tempfile

from detect import config
from legacy import audit, eligible, fingerprint, purge, storage, TARGETS
from release import Site, require, save, sha


def rehearsal(site):
    with tempfile.TemporaryDirectory(dir=site.state) as tmp:
        paths = []
        for name in ('unused','shared','design','active'):
            p = Path(tmp)/name
            p.write_text('synthetic fixture '+name)
            paths.append((p,dict(bucket_id='product-models',id='fixture',item_code='MO01',
                        name='models/fixture/'+name,version='1',protected=name=='design',
                        linked=name=='shared',is_public=name=='active')))
        def scan():
            return [dict(row,digest=sha(path)) for path,row in paths if path.exists()]
        def remove(row,digest):
            path = next(p for p,r in paths if r['name']==row['name'])
            require(sha(path)==digest,'File changed')
            path.unlink()
        plan = scan()
        require(purge(plan,fingerprint(plan),scan,remove)==1 and scan()==plan[1:],'Cleanup test failed')
        print('Synthetic removal verified. Shared, design-linked and active fixtures protected.')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action',choices=['audit','rehearse','unlist','purge'],default='audit',nargs='?')
    args = parser.parse_args()
    site = Site(config())
    require(not site.pending.exists(),'Pending recovery')
    before = site.inventory()
    rows = audit(site)
    report = site.state/'legacy.json'
    token = fingerprint(rows)
    print('Legacy products',len({r['id'] for r in rows}),'protected',
          len({r['id'] for r in rows if r['protected']}),'detached files',sum(map(eligible,rows)))
    if args.action in ('audit','rehearse'):
        save(report,json.dumps(rows,indent=2))
        print('Private report',report,'approval checksum',token)
        if args.action=='rehearse':
            rehearsal(site)
    else:
        require(json.loads(report.read_text())==rows,'Audit first or plan changed')
        site.idle()
        require(input('After backup and write freeze type '+args.action+' and approved checksum: ')==
                args.action+' '+token,'Approval mismatch')
        if args.action=='unlist':
            ids = {r['id'] for r in rows if not r['protected'] and r['is_public']}
            if ids:
                import uuid
                allowed = ','.join("'"+str(uuid.UUID(k))+"'" for k in ids)
                site.sql("UPDATE public.products SET is_public=false WHERE is_public AND item_code ~ '"+
                         TARGETS+"' AND id IN ("+allowed+");")
            print('Visibility changed only. Review design access before proceeding.')
        else:
            count = purge(rows,token,lambda:audit(site),lambda r,d:storage(site,r,d))
            print('Detached files removed',count)
    require(before==site.inventory(),'Inventory changed. Investigate concurrent edits.')


if __name__=='__main__':
    main()
