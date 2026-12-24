create table public.product_import_batches (
 id uuid primary key default gen_random_uuid(), actor uuid not null default auth.uid(),
 created_at timestamptz not null default now(), action text not null,
 previous jsonb not null, applied jsonb not null, undone_at timestamptz
);
alter table public.product_import_batches enable row level security;
revoke all on public.product_import_batches from public,anon,authenticated;

create function public.import_state(k uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('product',to_jsonb(p),
 'categories',coalesce((select jsonb_agg(to_jsonb(c) order by category_id) from public.product_category_map c where product_id=k),'[]'),
 'images',coalesce((select jsonb_agg(to_jsonb(i) order by id) from public.product_images i where product_id=k),'[]'))
 from public.products p where p.id=k
$$;
revoke all on function public.import_state(uuid) from public,anon,authenticated;

-- The same resolver runs at preview and commit. A failed commit rolls back the workbook.
create or replace function public.import_products(rows_in jsonb, action_in text default 'check')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 before_rows jsonb='{}'; after_rows jsonb='{}'; prev jsonb;
 r jsonb; a text[]; old public.products; pid uuid; bid uuid; cat uuid; mat uuid;
 model text; candidates text[]; code text; rec boolean; files text[]; photo text;
 out_rows jsonb='[]'; msg text; seen text[]='{}'; models text[]='{}'; pos int; was_active boolean;
begin
 if not coalesce(public.user_is_catalogue_editor(auth.uid()),false) then raise insufficient_privilege; end if;
 if action_in is null or action_in not in ('check','draft','publish') or jsonb_typeof(rows_in)<>'array'
 or jsonb_array_length(rows_in) not between 1 and 1000 then raise exception 'batch'; end if;
 if action_in<>'check' then perform pg_advisory_xact_lock(hashtextextended('catalogue import',0)); end if;
 for r in select value from jsonb_array_elements(rows_in) loop
  begin
   a:=array(select trim(value) from jsonb_array_elements_text(r->'cells'));
   if cardinality(a)=21 then a:=a||array['','']; end if;
   a[3]:=case a[3] when '自家' then 'house' when '品牌' then 'brand' else a[3] end;
   a[11]:=case a[11] when '是' then 'Y' when '否' then 'N' when '待確認' then 'UNCONFIRMED' when '待确认' then 'UNCONFIRMED' else a[11] end;
   for j in 1..23 loop if j in (4,12,13,16) and a[j] in ('不適用','不适用') then a[j]:='N/A'; end if; end loop;
   for j in 10..18 by 8 loop
    if a[j]<>'' then a[j]:=coalesce((select name from public.catalogue_options where kind=case when j=10 then 'origin' else 'unit' end and is_active and a[j] in (name,name_zh_hant,name_zh_hans)),a[j]);end if;
   end loop;
   code:=a[1];
   if cardinality(a) is distinct from 23 or r->>'id' is null or array_position(a,null) is not null or code='' or a[2]='' or length(code)>100 then raise exception 'required'; end if;
   if lower(code)=any(seen) then raise exception 'duplicate'; end if;
   seen:=array_append(seen,lower(code));
   if (select count(*) from public.products where lower(item_code)=lower(code))>1 then raise exception 'duplicate'; end if;
   select * into old from public.products where lower(item_code)=lower(code) for update;
   pid:=coalesce(old.id,(r->>'id')::uuid);
   prev:=jsonb_build_array(old.item_code,old.name,a[3],a[4],
     (select c.name from public.product_category_map m join public.product_categories c on c.id=m.category_id where m.product_id=pid and m.is_primary),
     old.size_text,coalesce(old.description,old.description_en),(select name from public.product_materials where id=old.material_id),
     old.material_content,old.origin,case old.recycled when true then 'Y' when false then 'N' end,old.recycled_material,old.recycled_percent,
     old.thumbnail_url,null,old.artwork_key,old.moq_qty,old.moq_unit,old.lead_time_max_days,old.name_zh_hant,old.name_zh_hans,old.description_zh_hant,old.description_zh_hans);
   was_active:=coalesce(old.status='active',false);
   if action_in<>'check' and (pid is distinct from (r->>'id')::uuid or old.updated_at is distinct from (r->>'stamp')::timestamptz)
     then raise exception 'changed';end if;
   if old.id is not null and exists(select from public.product_editor_drafts where product_id=old.id) then raise exception 'changed';end if;
   if old.status='archived' or (was_active and action_in='draft') then raise exception 'active';end if;
   bid:=null;
   if lower(a[3])='brand' then
    bid:=(select id from public.brands where is_active and lower(name)=lower(a[4]));
    if bid is null then raise exception 'brand'; end if;
   elsif lower(a[3])<>'house' or lower(a[4]) not in ('','n/a') then raise exception 'brand'; end if;
   if old.id is not null and bid is distinct from old.brand_id then raise exception 'scope'; end if;
   cat:=(select id from public.product_categories where is_active and (lower(name)=lower(a[5]) or a[5] in (name_zh_hant,name_zh_hans)));
   if cat is null then raise exception 'category';end if;
   mat:=old.material_id;
   if a[8]<>'' then
    mat:=(select id from public.product_materials where is_active and (lower(name)=lower(a[8]) or a[8] in (name_zh_hant,name_zh_hans)));
    if mat is null then raise exception 'material';end if;
   end if;
   if (a[10]<>'' and not exists(select from public.catalogue_options where kind='origin' and is_active and name=a[10]))
    or (a[18]<>'' and not exists(select from public.catalogue_options where kind='unit' and is_active and name=a[18])) then raise exception 'options';end if;
   if a[17] !~ '^([1-9][0-9]{0,8})?$' or a[19] !~ '^([1-9][0-9]{0,7})?$' then raise exception 'number';end if;
   if a[11]='' and old.recycled and a[12]='' and a[13]='' then
    a[12]:=old.recycled_material;a[13]:=old.recycled_percent::text;
   end if;
   rec:=case upper(a[11]) when 'Y' then true when 'N' then false when '' then old.recycled else null end;
   if upper(a[11]) not in ('Y','N','','UNCONFIRMED') or
    (rec and (upper(a[12]) in ('','N/A') or a[13]!~ '^[0-9]+([.][0-9]+)?$' or a[13]::numeric<=0 or a[13]::numeric>100))
    or (rec is not true and (upper(a[12]) not in ('','N/A') or upper(a[13]) not in ('','N/A'))) then raise exception 'recycle';end if;
   model:=old.artwork_key;
   if upper(a[16]) not in ('','N/A') then
    if not public.artwork_access() then raise exception 'operator';end if;
    select array_agg(distinct ar.model_key) into candidates from public.artwork_intakes i
      join public.artwork_releases ar using(fingerprint), lateral jsonb_array_elements(i.files) f
      where lower(f->>'name')=lower(a[16]) and ar.stage='live' and (i.product_id is null or i.product_id=pid);
    if coalesce(cardinality(candidates),0)<>1 then raise exception 'artwork';end if;
    model:=candidates[1];
    if model=any(models) or (old.artwork_key is not null and old.artwork_key<>model)
     or exists(select from public.products where artwork_key=model and id<>pid) then raise exception 'linked';end if;
    models:=array_append(models,model);
   end if;
   -- Localised options can refer to the same stored ID. Do not flag those as edits.
   if old.id is not null then
    if exists(select from public.product_category_map where product_id=pid and category_id=cat and is_primary)
      then prev:=jsonb_set(prev,'{4}',r->'cells'->4); end if;
    if mat is not distinct from old.material_id then prev:=jsonb_set(prev,'{7}',r->'cells'->7);end if;
    if old.origin=a[10] then prev:=jsonb_set(prev,'{9}',r->'cells'->9);end if;
    if rec is not distinct from old.recycled then prev:=jsonb_set(prev,'{10}',r->'cells'->10);end if;
    if not coalesce(rec,false) and old.recycled_material is null and old.recycled_percent is null then
     prev:=jsonb_set(jsonb_set(prev,'{11}',r->'cells'->11),'{12}',r->'cells'->12);
    end if;
    if old.moq_unit=a[18] then prev:=jsonb_set(prev,'{17}',r->'cells'->17);end if;
    if old.artwork_key is not distinct from model then prev:=jsonb_set(prev,'{15}',r->'cells'->15);end if;
    if old.lead_time_min_days is distinct from old.lead_time_max_days then
     prev:=jsonb_set(prev,'{18}',to_jsonb(concat_ws('–',old.lead_time_min_days,old.lead_time_max_days)));
    end if;
   end if;
   if action_in<>'check' then
    before_rows:=before_rows||jsonb_build_object(pid::text,public.import_state(pid));
    if a[14]<>'' and coalesce(jsonb_array_length(r->'photos'),0)=0 then raise exception 'photo';end if;
    if model is distinct from r->>'model' then raise exception 'changed';end if;
    if old.id is null then
     insert into public.products(id,name,slug,item_code,brand_id,status,is_public)
     values(pid,a[2],'item-'||pid,code,bid,'draft',false);
    end if;
    update public.products set name=a[2],name_en=null,name_zh_hant=coalesce(nullif(a[20],''),name_zh_hant),
     name_zh_hans=coalesce(nullif(a[21],''),name_zh_hans),size_text=coalesce(nullif(a[6],''),size_text),
     description=coalesce(nullif(a[7],''),description),
     description_zh_hant=coalesce(nullif(a[22],''),description_zh_hant),description_zh_hans=coalesce(nullif(a[23],''),description_zh_hans),material_id=mat,material_content=coalesce(nullif(a[9],''),material_content),
     origin=coalesce(nullif(a[10],''),origin),recycled=rec,
     recycled_material=case when rec then a[12] end,recycled_percent=case when rec then a[13]::numeric end,
     moq_qty=coalesce(nullif(a[17],'')::int,moq_qty),moq_unit=coalesce(nullif(a[18],''),moq_unit,'pieces'),
     lead_time_min_days=coalesce(nullif(a[19],'')::int,lead_time_min_days),
     lead_time_max_days=coalesce(nullif(a[19],'')::int,lead_time_max_days),
     artwork_key=model,updated_at=now() where id=pid;
    update public.product_category_map set is_primary=false where product_id=pid and is_primary;
    insert into public.product_category_map(product_id,category_id,is_primary) values(pid,cat,true)
     on conflict(product_id,category_id) do update set is_primary=true;
    files:=array(select jsonb_array_elements_text(r->'photos'));
    if cardinality(files)>0 then
     if a[14]<>'' then update public.product_images set is_primary=false where product_id=pid and is_primary; end if;
     select coalesce(max(sort_order),-1)+1 into pos from public.product_images where product_id=pid;
     foreach photo in array files loop
      if photo is null or photo not like 'images/'||pid||'/%' or not exists(
       select from storage.objects o where o.bucket_id='catalogue-photos' and o.name=photo
        and (o.owner_id=auth.uid()::text or exists(select from public.product_images pi
             where pi.product_id=pid and pi.url='catalogue-photo:'||photo))
      ) then raise exception 'photo'; end if;
      if exists(select from public.product_images where product_id=pid and url='catalogue-photo:'||photo) then
       if photo=files[1] and a[14]<>'' then
        update public.product_images set is_primary=true where product_id=pid and url='catalogue-photo:'||photo;
       end if;
       continue;
      end if;
      insert into public.product_images(product_id,url,is_primary,sort_order,alt_text)
       values(pid,'catalogue-photo:'||photo,photo=files[1] and a[14]<>'',pos,a[2]);
      pos:=pos+1;
     end loop;
     if a[14]<>'' then update public.products set thumbnail_url='catalogue-photo:'||files[1] where id=pid;end if;
    end if;
    if action_in='publish' then update public.products set status='active',is_public=true where id=pid;end if;
   end if;
   out_rows:=out_rows||jsonb_build_object('id',pid,'stamp',old.updated_at,'model',model,'existing',old.id is not null,'active',was_active,
    'previous',prev,'prior',array(select i.url from public.product_images i where i.product_id=pid and i.url like 'catalogue-photo:images/%'));
  exception when others then
   msg:=sqlerrm;
   if action_in<>'check' then raise exception 'row %: %',jsonb_array_length(out_rows)+5,msg;end if;
   out_rows:=out_rows||jsonb_build_object('error',msg);
  end;
 end loop;
 if action_in<>'check' then
  select jsonb_object_agg(k,public.import_state(k::uuid)) into after_rows from jsonb_object_keys(before_rows) k;
  insert into public.product_import_batches(action,previous,applied) values(action_in,before_rows,after_rows);
 end if;
 return out_rows;
end $$;
revoke all on function public.import_products(jsonb,text) from public,anon;
grant execute on function public.import_products(jsonb,text) to authenticated;
notify pgrst,'reload schema';

create function public.import_history(undo uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare batch public.product_import_batches; k uuid; v jsonb; prior public.products;
begin
 if not coalesce(public.user_is_catalogue_editor(auth.uid()),false) then raise insufficient_privilege; end if;
 if undo is not null then
  perform pg_advisory_xact_lock(hashtextextended('catalogue import',0));
  select * into strict batch from public.product_import_batches where id=undo and undone_at is null for update;
  for k in select jsonb_object_keys(batch.applied)::uuid order by 1 loop
   perform from public.products where id=k for update;
   perform from public.product_images where product_id=k for update;
   perform from public.product_category_map where product_id=k for update;
   if public.import_state(k) is distinct from batch.applied->k::text or exists(select from public.product_editor_drafts where product_id=k) then
    raise exception 'changed';
   end if;
   v:=batch.previous->k::text;
   if v='null'::jsonb then
    -- Keep dependent quotes and saved designs intact.
    update public.products set status='draft',is_public=false where id=k;
   else
    prior:=jsonb_populate_record(null::public.products,v->'product');
    update public.products set name=prior.name,name_en=prior.name_en,name_zh_hant=prior.name_zh_hant,name_zh_hans=prior.name_zh_hans,
     description=prior.description,description_zh_hant=prior.description_zh_hant,description_zh_hans=prior.description_zh_hans,
     material_id=prior.material_id,material_content=prior.material_content,size_text=prior.size_text,origin=prior.origin,
     recycled=prior.recycled,recycled_material=prior.recycled_material,recycled_percent=prior.recycled_percent,
     moq_qty=prior.moq_qty,moq_unit=prior.moq_unit,lead_time_min_days=prior.lead_time_min_days,lead_time_max_days=prior.lead_time_max_days,
     artwork_key=prior.artwork_key,thumbnail_url=prior.thumbnail_url,status=prior.status,is_public=prior.is_public where id=k;
    delete from public.product_category_map where product_id=k;
    insert into public.product_category_map select * from jsonb_populate_recordset(null::public.product_category_map,v->'categories');
    delete from public.product_images where product_id=k and id not in (select (i->>'id')::uuid from jsonb_array_elements(v->'images') i);
    update public.product_images set is_primary=false where product_id=k and is_primary;
    update public.product_images set is_primary=true where product_id=k and id in (select (i->>'id')::uuid from jsonb_array_elements(v->'images') i where (i->>'is_primary')::boolean);
   end if;
  end loop;
  update public.product_import_batches set undone_at=now() where id=undo;
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'time',created_at,'action',action,'undone',undone_at,
 'codes',(select jsonb_agg(val->'product'->>'item_code') from jsonb_each(applied) x(key,val))) order by created_at desc),'[]')
 from (select * from public.product_import_batches order by created_at desc limit 50) t);
end $$;
revoke all on function public.import_history(uuid) from public,anon;
grant execute on function public.import_history(uuid) to authenticated;
notify pgrst,'reload schema';
