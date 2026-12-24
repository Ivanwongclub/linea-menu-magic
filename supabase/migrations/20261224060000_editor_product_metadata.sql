-- Restrict editor metadata to the same published, authorised products as geometry.
create or replace function public.editor_surfaces() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(item || jsonb_build_object(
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
