-- Draft and released masks have independent revision counters. Catalogue
-- visibility is inherited from products RLS, including private brand rows.
create table public.product_processing_rules (
  product_id uuid not null references public.products(id) on delete cascade,
  stage text not null check (stage in ('draft','live')),
  storage_path text not null,
  scale_factor double precision not null check (scale_factor > 0 and scale_factor < 'Infinity'::double precision),
  revision integer not null check (revision > 0),
  rules jsonb not null check (jsonb_typeof(rules) = 'object' and rules ? 'areas'
    and jsonb_typeof(rules->'areas') = 'array' and jsonb_array_length(rules->'areas') <= 64),
  updated_at timestamptz not null default now(),
  updated_by uuid not null default auth.uid(),
  primary key(product_id,stage)
);
alter table public.product_processing_rules enable row level security;
revoke all on public.product_processing_rules from anon, authenticated;
grant select (product_id,stage,storage_path,scale_factor,rules,revision) on public.product_processing_rules to anon, authenticated;
grant insert (product_id,stage,storage_path,scale_factor,rules,revision),
  update (storage_path,scale_factor,rules,revision) on public.product_processing_rules to authenticated;

create policy "Processing releases follow product access" on public.product_processing_rules
for select to anon, authenticated using (
  public.user_is_catalogue_editor(auth.uid()) or
  (stage = 'live' and exists (
    select 1 from public.products p where p.id=product_id and p.model_storage_path=storage_path
      and p.model_scale_factor=scale_factor and p.model_scale_status='confirmed'
  ))
);
create policy "Catalogue staff author regions" on public.product_processing_rules
for insert to authenticated with check (public.user_is_catalogue_editor(auth.uid()));
create policy "Catalogue staff revise regions" on public.product_processing_rules
for update to authenticated using (public.user_is_catalogue_editor(auth.uid()))
with check (public.user_is_catalogue_editor(auth.uid()));

create function public.check_processing_revision() returns trigger language plpgsql
set search_path = '' as $$
begin
  if new.revision <> (case when tg_op='INSERT' then 1 else old.revision+1 end)
    or not exists(select 1 from public.products p where p.id=new.product_id
      and p.model_storage_path=new.storage_path and p.model_scale_factor=new.scale_factor
      and p.model_scale_status='confirmed') then
    raise exception 'Refresh product model and processing revision';
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger processing_revision before insert or update on public.product_processing_rules
for each row execute function public.check_processing_revision();
