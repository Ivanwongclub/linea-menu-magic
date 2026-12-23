-- Older uploads can live under the buyer's own folder, without a brand on
-- the asset. Check their saved owners' references before granting access.
create index if not exists history_version_logos on public.design_versions
 using gin (recipe jsonb_path_ops);
create index if not exists history_case_logos on public.sales_cases
 using gin (snapshot jsonb_path_ops);

create function public.history_attachment_allowed(path text, removing boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select not exists (
   select from public.design_assets a
   cross join lateral (select jsonb_build_object('layers',jsonb_build_array(
     jsonb_build_object('content',jsonb_build_object('asset_id',a.id)))) as pattern) ref
   where a.storage_path=path and (
     exists (select from public.design_versions v join public.designs d on d.id=v.design_id
       where v.recipe @> ref.pattern and d.owner_id=a.owner_id
         and (removing or not public.history_scope(d.brand_id,d.product_id,v.recipe->>'artwork_key')))
     or exists (select from public.sales_cases c where c.buyer=a.owner_id
       and c.snapshot @> jsonb_build_object('recipe',ref.pattern)
       and (removing or not public.case_visible(c)))
   )
 )
$$;
revoke all on function public.history_attachment_allowed(text,boolean) from public;
grant execute on function public.history_attachment_allowed(text,boolean) to authenticated;
create policy history_asset_read on public.design_assets as restrictive for select to authenticated
 using (public.history_attachment_allowed(storage_path,false));
create policy history_asset_keep on public.design_assets as restrictive for delete to authenticated
 using (public.history_attachment_allowed(storage_path,true));

-- The editor deletes the metadata first. Keep the bytes while a row still
-- exists, even if a storage request arrives outside the editor.
create function public.design_file_unlinked(path text)
returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select from public.design_assets where storage_path=path)
$$;
revoke all on function public.design_file_unlinked(text) from public;
grant execute on function public.design_file_unlinked(text) to authenticated;
create policy history_object_read on storage.objects as restrictive for select to authenticated
 using (bucket_id <> 'design-uploads' or public.history_attachment_allowed(name,false));
create policy history_object_keep on storage.objects as restrictive for delete to authenticated
 using (bucket_id <> 'design-uploads' or public.design_file_unlinked(name));
create policy history_object_replace on storage.objects as restrictive for update to authenticated
 using (bucket_id <> 'design-uploads' or public.design_file_unlinked(name))
 with check (bucket_id <> 'design-uploads' or public.design_file_unlinked(name));
