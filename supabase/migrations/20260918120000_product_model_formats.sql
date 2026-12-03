create table public.product_model_formats (
  product_id uuid not null references public.products(id) on delete cascade,
  format text not null check (format in ('stl', 'obj', 'glb')),
  storage_path text not null unique,
  primary_storage_path text not null,
  raw_primary double precision not null check (raw_primary > 0 and raw_primary < 'Infinity'::double precision),
  scale_factor double precision check (scale_factor > 0 and scale_factor < 'Infinity'::double precision),
  primary key (product_id, format)
);

alter table public.product_model_formats enable row level security;
grant select on public.product_model_formats to anon, authenticated;
grant insert, update, delete on public.product_model_formats to authenticated;

create policy "Read formats for accessible products"
on public.product_model_formats for select to anon, authenticated
using (exists (
  select 1 from public.products p
  where p.id = product_model_formats.product_id
    and (
      (p.model_storage_path = primary_storage_path and p.model_scale_status = 'confirmed' and scale_factor is not null)
      or public.user_is_catalogue_editor(auth.uid())
    )
));

create policy "Catalogue editors manage model formats"
on public.product_model_formats for all to authenticated
using (public.user_is_catalogue_editor(auth.uid()))
with check (public.user_is_catalogue_editor(auth.uid()));
