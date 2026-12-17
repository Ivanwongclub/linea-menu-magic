"""Optional one-time setup by the target site's authorised administrator."""
import argparse
import os
import subprocess
import tempfile
import uuid

from detect import config
from release import Site, require

# Same HS256 issuer as the existing standalone worker. No service key leaves Storage.
SIGN = """
const {createHmac}=require("crypto");
const key=process.env.AUTH_JWT_SECRET || process.env.PGRST_JWT_SECRET || process.env.JWT_SECRET;
if(!key)throw Error("Missing signing key");
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const now=Math.floor(Date.now()/1000);
const msg=enc({alg:"HS256",typ:"JWT"})+"."+enc({role:"winc_converter",iss:"supabase",iat:now,exp:now+365*86400});
console.log(msg+"."+createHmac("sha256",key).update(msg).digest("base64url"));
"""


def provision(site):
    require(not site.jwt.exists() and not site.current()['worker'],'Existing worker or credential. Use site rotation procedure.')
    folder = site.jwt.parent
    folder.mkdir(mode=0o700,exist_ok=True)
    require(not folder.is_symlink() and folder.stat().st_mode & 0o077 == 0,
            'Expected private worker directory')
    with tempfile.NamedTemporaryFile(dir=folder) as f:
        subprocess.run(['docker','exec',site.name+'-storage-1','node','-e',SIGN],
                       stdout=f,check=True)
        require(100 < os.fstat(f.fileno()).st_size < 4096,'Unexpected issuer response')
        # Readable by container uid 1000, contained within a host-only directory.
        os.fchmod(f.fileno(),0o444)
        os.link(f.name,site.jwt)
    print('Worker credential installed for one year. Schedule rotation before expiry.')


def operator(site, user):
    uid = str(uuid.UUID(user))
    site.sql(f"""SET LOCAL ROLE postgres;
    LOCK TABLE public.artwork_operators IN SHARE ROW EXCLUSIVE MODE;
    DO $$ BEGIN
      IF NOT coalesce(public.user_is_catalogue_editor('{uid}'),false)
        OR EXISTS (SELECT FROM public.artwork_operators WHERE user_id<>'{uid}')
      THEN RAISE EXCEPTION 'Check existing authorised operator or catalogue role'; END IF;
      INSERT INTO public.artwork_operators(user_id) VALUES ('{uid}') ON CONFLICT DO NOTHING;
    END $$;""")
    print('Designated catalogue editor enabled for private artwork.')


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action',choices=['worker','operator'])
    action = parser.parse_args().action
    site = Site(config())
    require(not site.pending.exists(),'Pending recovery')
    print('Site',site.name,site.url)
    if action=='worker':
        require(input('Type the site name to provision a converter credential: ')==site.name,'Cancelled')
        provision(site)
    else:
        operator(site,input('Approved catalogue editor UUID for private artwork: ').strip())
