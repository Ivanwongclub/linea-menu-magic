-- An unattached model can be reviewed by staff but has no storefront identity.
create table public.catalogue_models (
  model_key text primary key check(model_key ~ '^[a-f0-9]{16}$'),
  descriptor jsonb not null check(descriptor->>'key'=model_key)
);
alter table public.catalogue_models enable row level security;
revoke all on public.catalogue_models from public,anon,authenticated;
alter table public.products add column artwork_key text unique,
 add column size_text text, add column material_content text,
 add column recycled boolean, add column recycled_material text,
 add column recycled_percent numeric check(recycled_percent between 0 and 100);
create function public.validate_model_link() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.artwork_key is not null and new.artwork_key is distinct from old.artwork_key and
 not exists(select from public.catalogue_models where model_key=new.artwork_key) and
 not exists(select from public.artwork_releases where model_key=new.artwork_key and stage in ('approved','live')) then
 raise exception 'Invalid model'; end if;
 return new;
end $$;
create trigger check_model_link before insert or update of artwork_key on public.products for each row execute function public.validate_model_link();

create function public.catalogue_access(b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select b is null or exists(select from public.brand_memberships m join public.brands br on br.id=m.brand_id where br.is_active and m.user_id=auth.uid() and m.brand_id=b)
$$;
create policy catalogue_visibility on public.products as restrictive for select to anon,authenticated
 using(public.user_is_catalogue_editor(auth.uid()) or (status='active' and is_public and public.catalogue_access(brand_id)));
create policy catalogue_images on public.product_images as restrictive for select to anon,authenticated
 using(exists(select from public.products p where p.id=product_id));
create function public.link_visible(k text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.products where artwork_key=k and status='active' and is_public and public.catalogue_access(brand_id))
$$;
create or replace function public.editor_surfaces() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(item order by item->>'id'),'[]') from (
 select descriptor item from public.catalogue_models where public.link_visible(model_key)
 union all select jsonb_build_object('id','A'||serial_no,'key',model_key,'layers',layers,'category',category,
 'chunks',chunks,'cards',cards,'kind','obj','missing',0,'parents','[]'::jsonb,'points','[]'::jsonb,
 'faces',(select sum(n) from unnest(layers) n)) from public.artwork_releases where stage='live' and public.link_visible(model_key)
 ) s
$$;
create or replace function public.surface_visible(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.artwork_releases r where (path=any(r.chunks) or path=any(r.cards)) and public.link_visible(model_key)
 and (stage='live' or (stage in ('approved','archived') and public.pinned_artwork(model_key))))
 or exists(select from public.catalogue_models where public.link_visible(model_key) and (descriptor->'chunks' ? path or descriptor->'cards' ? path))
$$;
create function public.cms_models() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(item||jsonb_build_object('product',p.id,'published',p.status='active' and p.is_public) order by item->>'id'),'[]')
 from (select descriptor item from public.catalogue_models
 union all select jsonb_build_object('id','A'||serial_no,'key',model_key,'category',category,'layers',layers,'chunks',chunks,'cards',cards,'kind','obj','points','[]'::jsonb,'parents','[]'::jsonb,'missing',0,'faces',(select sum(n) from unnest(layers)n),'stage',stage)
 from public.artwork_releases where stage in ('approved','live')) s
 left join public.products p on p.artwork_key=item->>'key' where public.user_is_catalogue_editor(auth.uid())
$$;
create function public.cms_members() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'email',u.email,'brands',array(select brand_id from public.brand_memberships where user_id=u.id and role='member')) order by email),'[]')
 from auth.users u where public.user_is_catalogue_editor(auth.uid())
$$;
revoke execute on function public.cms_models(),public.cms_members() from public,anon;
grant execute on function public.cms_models(),public.cms_members() to authenticated;
create policy cms_brands on public.brands for all to authenticated using(public.user_is_catalogue_editor(auth.uid())) with check(public.user_is_catalogue_editor(auth.uid()));
create policy cms_memberships on public.brand_memberships for select to authenticated using(public.user_is_catalogue_editor(auth.uid()));
create policy cms_grant on public.brand_memberships for insert to authenticated with check(role='member' and public.user_is_catalogue_editor(auth.uid()));
create policy cms_revoke on public.brand_memberships for delete to authenticated using(role='member' and public.user_is_catalogue_editor(auth.uid()));
create table public.catalogue_options(id uuid primary key default gen_random_uuid(),kind text check(kind in ('origin','unit')) not null,name text not null,name_zh_hant text not null,name_zh_hans text not null,is_active boolean not null default true,sort_order integer not null default 0,unique(kind,name));
alter table public.catalogue_options enable row level security;
grant select on public.catalogue_options to anon,authenticated;
grant insert,update,delete on public.catalogue_options to authenticated;
create policy options_read on public.catalogue_options for select using(true);
create policy options_edit on public.catalogue_options for all to authenticated using(public.user_is_catalogue_editor(auth.uid())) with check(public.user_is_catalogue_editor(auth.uid()));
insert into public.catalogue_options(kind,name,name_zh_hant,name_zh_hans) values ('origin','China','中國','中国'),('origin','Vietnam','越南','越南'),('origin','India','印度','印度'),('unit','pieces','件','件'),('unit','metres','米','米'),('unit','sets','套','套');
notify pgrst,'reload schema';
-- Deny direct geometry requests as well as filtering the picker.
create function public.check_catalogue_chunk(chunk text) returns void language plpgsql stable security definer set search_path='' as $$
begin
 if chunk !~ '^[0-9a-f]{64}$' or not (public.artwork_access() or public.surface_visible(chunk)) then
   raise insufficient_privilege;
 end if;
end $$;
grant execute on function public.check_catalogue_chunk(text) to anon,authenticated;
create function public.protect_option() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (tg_op='DELETE' or new.name<>old.name or new.kind<>old.kind) and exists(
   select from public.products where (old.kind='origin' and origin=old.name) or (old.kind='unit' and moq_unit=old.name)
 ) then raise exception 'Option in use'; end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
create trigger referenced_option before delete or update on public.catalogue_options for each row execute function public.protect_option();
create policy processing_scope on public.artwork_processing as restrictive for select to anon,authenticated using(public.artwork_access() or public.link_visible(model_key));
-- When the uploader picked a product, attach the reviewed conversion without replacing another link.
create function public.connect_reviewed_model() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.stage='live' and old.stage='approved' then
   update public.products p set artwork_key=new.model_key from public.artwork_intakes i
    where i.fingerprint=new.fingerprint and i.product_id=p.id and p.artwork_key is null
    and not exists(select from public.products where artwork_key=new.model_key);
 end if;
 return new;
end $$;
create trigger attach_after_review after update of stage on public.artwork_releases for each row execute function public.connect_reviewed_model();
notify pgrst,'reload schema';
create or replace function public.artwork_structure(k text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',s.revision,'count',s.part_count,'groups',s.groups)
 from public.artwork_structures s where s.model_key=k and (public.artwork_access() or public.link_visible(k))
$$;
create function public.design_model_access(k text) returns boolean language sql stable security definer set search_path='' as $$
 select k is null or public.link_visible(k) or public.user_is_catalogue_editor(auth.uid())
$$;
create policy design_model_scope on public.designs as restrictive for all to authenticated
 using(public.design_model_access(draft_recipe->>'artwork_key'))
 with check(public.design_model_access(draft_recipe->>'artwork_key'));
create policy version_model_scope on public.design_versions as restrictive for select to authenticated
 using(public.design_model_access(recipe->>'artwork_key'));
-- Bind editor saves to the actual linked product, even for accounts with several brands.
create function public.bind_design_product() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.draft_recipe->>'artwork_key' is not null then
   select id,brand_id into strict new.product_id,new.brand_id from public.products
   where artwork_key=new.draft_recipe->>'artwork_key' and public.link_visible(artwork_key);
 end if;
 return new;
end $$;
create trigger bind_design before insert or update of draft_recipe on public.designs for each row execute function public.bind_design_product();
create function public.cms_model_owner(k text) returns table(product uuid,brand uuid) language sql stable security definer set search_path='' as $$
 select id,brand_id from public.products where artwork_key=k and public.link_visible(k)
$$;
revoke all on function public.cms_model_owner(text) from public,anon;
grant execute on function public.cms_model_owner(text) to authenticated;
notify pgrst,'reload schema';
create table public.product_editor_drafts(
 product_id uuid not null references public.products on delete cascade,
 editor uuid not null default auth.uid() references auth.users on delete cascade,
 fields jsonb not null check(jsonb_typeof(fields)='object'),
 primary key(product_id,editor)
);
alter table public.product_editor_drafts enable row level security;
revoke all on public.product_editor_drafts from public,anon,authenticated;
grant select,insert,update,delete on public.product_editor_drafts to authenticated;
create policy personal_product_drafts on public.product_editor_drafts for all to authenticated
 using(editor=auth.uid() and public.user_is_catalogue_editor(auth.uid()))
 with check(editor=auth.uid() and public.user_is_catalogue_editor(auth.uid()));
notify pgrst,'reload schema';
