"""Only detached, explicitly approved product files can be purged."""
import hashlib
import json
import re
from release import output, require

# Match only the retired seed family. Preserve general catalogue photos.
TARGETS = r'^(MO(0[1-9]|1[2-4])|SEED-BTN-001)$'
SQL = """
WITH old AS (
 SELECT p.id,p.item_code,p.is_public,
 EXISTS (SELECT FROM public.designs d WHERE d.product_id=p.id
   OR strpos(d::text,p.id::text)>0 OR strpos(d::text,p.item_code)>0)
 OR EXISTS (SELECT FROM public.design_versions v WHERE strpos(v::text,p.id::text)>0
   OR strpos(v::text,p.item_code)>0)
 OR EXISTS (SELECT FROM public.artwork_intakes i WHERE i.product_id=p.id)
 OR EXISTS (SELECT FROM public.artwork_reviews r WHERE r.product_id=p.id) AS protected
 FROM public.products p WHERE p.item_code ~ '%s'
)
SELECT coalesce(json_agg(row_to_json(t) order by t.id,t.bucket_id,t.name),'[]') FROM (
 SELECT p.*,o.bucket_id,o.name,o.version,o.id AS object_id,
 EXISTS (SELECT FROM public.products x WHERE strpos(x::text,o.name)>0)
 OR EXISTS (SELECT FROM public.product_images x WHERE strpos(x.url,o.name)>0)
 OR EXISTS (SELECT FROM public.designs x WHERE strpos(x::text,o.name)>0)
 OR EXISTS (SELECT FROM public.design_versions x WHERE strpos(x::text,o.name)>0)
 OR EXISTS (SELECT FROM public.product_processing_rules x WHERE strpos(x::text,o.name)>0)
 AS linked
 FROM old p LEFT JOIN storage.objects o ON
 (o.bucket_id='product-models' AND starts_with(o.name,'models/'||p.id||'/'))
 OR (o.bucket_id='product-assets' AND starts_with(o.name,'images/'||p.id||'/'))
) t;
""" % TARGETS


def eligible(r):
    folder = {'product-models':'models','product-assets':'images'}.get(r['bucket_id'])
    if not folder or not r['name'] or not r['version']:
        return False
    prefix = folder+'/'+r['id']+'/'
    return bool(re.fullmatch(TARGETS,r['item_code']) and r['is_public'] is False
                and r['protected'] is False and r['linked'] is False
                and r['name'].startswith(prefix)
                and re.fullmatch(r'[a-zA-Z0-9_-][a-zA-Z0-9_./-]*',r['name'])
                and not any(x in ('','.','..') for x in r['name'].split('/')))


API = """
const [bucket,name,expected]=process.argv.slice(1);
const auth={Authorization:'Bearer '+process.env.SERVICE_KEY};
const url='http://127.0.0.1:5000/object/';
(async()=>{
 const r=await fetch(url+'authenticated/'+bucket+'/'+name,{headers:auth,redirect:'error'});
 if(!r.ok || !r.body) throw Error();
 const hash=require('crypto').createHash('sha256');
 for await(const chunk of r.body) hash.update(chunk);
 const actual=hash.digest('hex');
 if(expected){
   if(actual!==expected) throw Error();
   const result=await fetch(url+bucket,{method:'DELETE',headers:{...auth,'Content-Type':'application/json'},
      body:JSON.stringify({prefixes:[name]}),redirect:'error'});
   if(!result.ok) throw Error();
 }
 console.log(actual);
})().catch(()=>process.exit(1))
"""


def storage(site, row, expected=''):
    require(eligible(row),'Blocked legacy path')
    return output('docker','exec',site.name+'-storage-1','node','-e',API,
                  row['bucket_id'],row['name'],expected)


def audit(site):
    rows = json.loads(site.sql('SET TRANSACTION READ ONLY;\n'+SQL))
    for row in rows:
        if eligible(row):
            row['digest'] = storage(site,row)
    return rows


def fingerprint(rows):
    return hashlib.sha256(json.dumps(rows,sort_keys=True).encode()).hexdigest()


def purge(rows, approved, refresh, remove):
    require(fingerprint(rows)==approved and rows==refresh(),'Plan changed. Re-audit.')
    affected = 0
    for row in rows:
        if not eligible(row):
            continue
        require(row in refresh(),'References changed')
        remove(row,row['digest'])
        require(not any(r['name']==row['name'] and r['bucket_id']==row['bucket_id'] for r in refresh()),
                'Storage removal not confirmed')
        affected += 1
    return affected
