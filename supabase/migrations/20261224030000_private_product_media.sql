insert into storage.buckets(id,name,public,file_size_limit) values('catalogue-photos','catalogue-photos',false,16777216);
create function public.photo_visible(path text) returns boolean language sql stable security definer set search_path='' as $$
 select public.user_is_catalogue_editor(auth.uid()) or exists(
 select from public.products p join public.product_images i on i.product_id=p.id
 where split_part(path,'/',2)=p.id::text and i.url='catalogue-photo:'||path
 and p.status='active' and p.is_public and public.catalogue_access(p.brand_id))
$$;
create policy private_catalogue_photos on storage.objects as restrictive for all to anon,authenticated
 using(bucket_id<>'catalogue-photos' or public.photo_visible(name))
 with check(bucket_id<>'catalogue-photos' or public.user_is_catalogue_editor(auth.uid()));
create policy read_catalogue_photos on storage.objects for select to anon,authenticated
 using(bucket_id='catalogue-photos' and public.photo_visible(name));
create policy edit_catalogue_photos on storage.objects for all to authenticated
 using(bucket_id='catalogue-photos' and public.user_is_catalogue_editor(auth.uid()))
 with check(bucket_id='catalogue-photos' and public.user_is_catalogue_editor(auth.uid()));
-- A removed member must not reply to a quotation through its old URL.
alter function public.sales_action(jsonb) rename to sales_action_internal;
revoke execute on function public.sales_action_internal(jsonb) from public,anon,authenticated;
create function public.sales_action(p jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.sales_cases c where c.id=(p->>'id')::uuid and not public.design_model_access(c.snapshot->'recipe'->>'artwork_key')) then
 raise insufficient_privilege; end if;
 perform public.sales_action_internal(p);
end $$;
grant execute on function public.sales_action(jsonb) to anon,authenticated;
notify pgrst,'reload schema';
