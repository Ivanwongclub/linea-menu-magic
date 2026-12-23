"""Generate a transactional psql import from a reviewed display manifest. No network access."""
import json, pathlib, re, sys
models = json.loads(pathlib.Path(sys.argv[1]).read_text())
if not models or any(not re.fullmatch('[0-9]+', m['id']) or not re.fullmatch('[0-9a-f]{16}',m['key']) for m in models):
    raise ValueError("Invalid catalogue")
for field in ('id','key'):
    if len({m[field] for m in models}) != len(models):
        raise ValueError("Duplicate "+field)
print("""begin;
create temporary table incoming on commit drop as select value as m from jsonb_array_elements('"""+json.dumps(models).replace("'","''")+"""'::jsonb);
insert into public.catalogue_models select m->>'key',m from incoming on conflict do nothing;
insert into public.product_categories(name,name_zh_hant,name_zh_hans,slug,sort_order,family_id)
 select distinct en,zh,translate(zh,'鈕環繩飾屬標誌連','钮环绳饰属标志连'),'artwork-'||replace(lower(en),' ','-'),90,
 (select id from public.product_families where slug=case when en='Buttons' then 'buttons' else 'metal-hardware-accessories' end)
 from incoming cross join lateral (select split_part(m->>'category',' ',1) zh,regexp_replace(m->>'category','^[^ ]+ ','') en) f
 where not exists(select from public.product_categories where slug='artwork-'||replace(lower(en),' ','-'));
with added as (
 insert into public.products(artwork_key,item_code,name,name_en,name_zh_hant,name_zh_hans,slug,status,is_public,thumbnail_url,sort_order)
 select m->>'key','WINC-'||n,en||' #'||n,en||' #'||n,zh||' #'||n,translate(zh,'鈕環繩飾屬標誌連','钮环绳饰属标志连')||' #'||n,
 'winc-'||n,'active',true,'/artwork-cards/'||n||'-01.webp',n::int
 from incoming cross join lateral (select m->>'id' n,split_part(m->>'category',' ',1) zh,regexp_replace(m->>'category','^[^ ]+ ','') en) f
 on conflict(artwork_key) do nothing returning id,artwork_key
)
insert into public.product_category_map(product_id,category_id,is_primary)
select a.id,c.id,true from added a join incoming on m->>'key'=a.artwork_key
join public.product_categories c on c.slug='artwork-'||replace(lower(regexp_replace(m->>'category','^[^ ]+ ','')),' ','-');
do $$ begin
 if exists(select from incoming left join public.products on artwork_key=m->>'key' where products.id is null or brand_id is not null or item_code<>'WINC-'||(m->>'id')) then raise exception 'Conflicting assignment'; end if;
end $$;
commit;""")
