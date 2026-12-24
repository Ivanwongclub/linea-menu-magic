create table public.artwork_card_defaults (
  model_key text primary key,
  finish_code text not null check (finish_code ~ '^(0[1-9]|10)$')
);
alter table public.artwork_card_defaults enable row level security;
revoke all on public.artwork_card_defaults from public, anon, authenticated;
grant select,insert,update on public.artwork_card_defaults to authenticated;
create policy editor_defaults on public.artwork_card_defaults for all to authenticated
using(public.user_is_catalogue_editor(auth.uid()))
with check(public.user_is_catalogue_editor(auth.uid()) and exists (
  select from jsonb_array_elements(public.cms_models()) item
  where item->>'key'=model_key
));
-- Restrict editor metadata to the same published, authorised products as geometry.
create or replace function public.editor_surfaces() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(item || jsonb_build_object(
   'cardFinish',coalesce((select finish_code from public.artwork_card_defaults d where d.model_key=s.model_key),'07'),
   'productName',coalesce(nullif(p.name_en,''),p.name),'productCode',p.item_code,
   'titleHant',p.name_zh_hant,'titleHans',p.name_zh_hans,'sizeText',p.size_text,
   'category',coalesce(c.name,item->>'category'),'categoryHant',c.name_zh_hant,'categoryHans',c.name_zh_hans
 ) order by item->>'id'),'[]') from (
 select descriptor item,model_key from public.catalogue_models
 union all select jsonb_build_object('id','A'||serial_no,'key',model_key,'layers',layers,'category',category,
 'chunks',chunks,'cards',cards,'kind','obj','missing',0,'parents','[]'::jsonb,'points','[]'::jsonb,
 'faces',(select sum(n) from unnest(layers) n)),model_key from public.artwork_releases where stage='live'
 ) s
 join public.products p on p.artwork_key=s.model_key
 left join public.product_category_map m on m.product_id=p.id and m.is_primary
 left join public.product_categories c on c.id=m.category_id and c.is_active
 where p.status='active' and p.is_public and public.catalogue_access(p.brand_id)
$$;
create or replace function public.cms_models() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(item||jsonb_build_object('cardFinish',coalesce((select finish_code from public.artwork_card_defaults d where d.model_key=item->>'key'),'07'),'product',p.id,'published',p.status='active' and p.is_public) order by item->>'id'),'[]')
 from (select descriptor item from public.catalogue_models
 union all select jsonb_build_object('id','A'||serial_no,'key',model_key,'category',category,'layers',layers,'chunks',chunks,'cards',cards,'kind','obj','points','[]'::jsonb,'parents','[]'::jsonb,'missing',0,'faces',(select sum(n) from unnest(layers)n),'stage',stage)
 from public.artwork_releases where stage in ('approved','live')) s
 left join public.products p on p.artwork_key=item->>'key' where public.user_is_catalogue_editor(auth.uid())
$$;
