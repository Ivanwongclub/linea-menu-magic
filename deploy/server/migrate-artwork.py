import argparse
from pathlib import Path
import shutil
import sys
import tempfile

from detect import config
from release import Site, require
from transfer import apply, export, imports, receive, unpack, validate

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action',choices=['stage','export','verify','rehearse','apply'],nargs='?',default='stage')
    parser.add_argument('--file')
    args = parser.parse_args()
    path = Path(args.file).resolve() if args.file else None
    site = Site(config())
    base = site.state/'artwork'
    require(not site.pending.exists(),'Pending release recovery')
    if args.action=='apply':
        site.verify(site.current())
        apply(site,base)
    elif args.action=='verify':
        validate(base)
    else:
        require(shutil.disk_usage(site.state).free>10*1024**3,'Need 10 GiB staging headroom')
        if args.action=='stage':
            receive(base,path)
            print('Staged privately. Run bash deploy.sh then bash migrate-artwork.sh apply')
            return
        before = site.inventory()
        with tempfile.TemporaryDirectory(dir=site.state) as tmp:
            work = Path(tmp)
            package = work/'transfer.tar'
            digest = export(site,work,package)
            copy = work/'target'
            unpack(package,digest,copy)
            data = validate(copy)
            site.sql(imports(data,True))
            require(before==site.inventory(),'Inventory changed during rehearsal')
            if args.action=='export':
                final = site.state/'transfer.tar'
                require(not final.exists(),'Private export exists')
                package.rename(final)
                print('Private transfer.tar SHA-256',digest)
            else:
                print('Private transfer and temporary CMS import verified. Live inventory unchanged.')

if __name__=='__main__':
    try:
        main()
    except Exception as error:
        sys.exit('Transfer stopped: '+(str(error) if isinstance(error,RuntimeError) else type(error).__name__))

