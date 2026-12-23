-- Members can create their own branded logos without write access to another member's folder.
create policy member_logo_insert on storage.objects for insert to authenticated
 with check (bucket_id='design-uploads' and split_part(name,'/',2)=auth.uid()::text
   and split_part(name,'/',3)='logos' and public.history_file_allowed(name));
create policy member_logo_delete on storage.objects for delete to authenticated
 using (bucket_id='design-uploads' and split_part(name,'/',2)=auth.uid()::text
   and split_part(name,'/',3)='logos' and public.history_file_allowed(name));
-- Prevent reassignment of historical objects through an owner metadata edit.
create function public.fixed_asset_scope() returns trigger language plpgsql set search_path='' as $$
begin
 if (new.storage_path,new.brand_id,new.owner_id) is distinct from (old.storage_path,old.brand_id,old.owner_id)
 then raise insufficient_privilege; end if;
 return new;
end $$;
create trigger fixed_asset_scope before update on public.design_assets
 for each row execute function public.fixed_asset_scope();
