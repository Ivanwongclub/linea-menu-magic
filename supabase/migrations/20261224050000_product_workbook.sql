-- The same resolver runs at preview and commit. A failed commit rolls back the workbook.
create or replace function public.import_products(rows_in jsonb, action_in text default 'check')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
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
   code:=a[1];
   if cardinality(a) is distinct from 21 or r->>'id' is null or array_position(a,null) is not null or code='' or a[2]='' or length(code)>100 then raise exception 'required'; end if;
   if lower(code)=any(seen) then raise exception 'duplicate'; end if;
   seen:=array_append(seen,lower(code));
   if (select count(*) from public.products where lower(item_code)=lower(code))>1 then raise exception 'duplicate'; end if;
   select * into old from public.products where lower(item_code)=lower(code) for update;
   pid:=coalesce(old.id,(r->>'id')::uuid);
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
   cat:=(select id from public.product_categories where is_active and lower(name)=lower(a[5]));
   if cat is null then raise exception 'category';end if;
   mat:=old.material_id;
   if a[8]<>'' then
    mat:=(select id from public.product_materials where is_active and lower(name)=lower(a[8]));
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
   if action_in<>'check' then
    if a[14]<>'' and coalesce(jsonb_array_length(r->'photos'),0)=0 then raise exception 'photo';end if;
    if model is distinct from r->>'model' then raise exception 'changed';end if;
    if old.id is null then
     insert into public.products(id,name,slug,item_code,brand_id,status,is_public)
     values(pid,a[2],'item-'||pid,code,bid,'draft',false);
    end if;
    update public.products set name=a[2],name_en=null,name_zh_hant=coalesce(nullif(a[20],''),name_zh_hant),
     name_zh_hans=coalesce(nullif(a[21],''),name_zh_hans),size_text=coalesce(nullif(a[6],''),size_text),
     description=coalesce(nullif(a[7],''),description),material_id=mat,material_content=coalesce(nullif(a[9],''),material_content),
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
    'prior',array(select i.url from public.product_images i where i.product_id=pid and i.url like 'catalogue-photo:images/%'));
  exception when others then
   msg:=sqlerrm;
   if action_in<>'check' then raise exception 'row %: %',jsonb_array_length(out_rows)+5,msg;end if;
   out_rows:=out_rows||jsonb_build_object('error',msg);
  end;
 end loop;
 return out_rows;
end $$;
revoke all on function public.import_products(jsonb,text) from public,anon;
grant execute on function public.import_products(jsonb,text) to authenticated;
notify pgrst,'reload schema';
