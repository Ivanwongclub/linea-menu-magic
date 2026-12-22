-- Shared operator snapshots. No source files, URLs or customer designs.
create table public.structure_templates (
 id uuid primary key default gen_random_uuid(),
 label text not null check (length(trim(label)) between 1 and 60 and label !~ '[[:cntrl:]]'),
 source_key text not null check (source_key ~ '^[a-f0-9]{16}$'),
 category text not null check (length(category) between 1 and 100),
 parts integer not null check(parts>0),
 layout jsonb not null check(jsonb_typeof(layout)='array' and jsonb_array_length(layout) between 1 and parts),
 profile jsonb not null check(jsonb_typeof(profile)='array' and jsonb_array_length(profile)=parts),
 created_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id) on delete set null
);
create unique index structure_series_name on public.structure_templates(lower(trim(label)));
alter table public.structure_templates enable row level security;
revoke all on public.structure_templates from public,anon,authenticated;
grant select,insert(label,source_key,category,parts,layout,profile),delete on public.structure_templates to authenticated;
create policy "Structure operators only" on public.structure_templates for all to authenticated
 using(public.artwork_access()) with check(public.artwork_access());
notify pgrst,'reload schema';
