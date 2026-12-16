-- Fail if this identifier is already occupied. Never repurpose a public bucket.
insert into storage.buckets(id,name,public,file_size_limit)
values ('artwork-originals','artwork-originals',false,104857600);

-- Explicit opt-in, independent of catalogue editing permissions.
create table public.artwork_operators (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.artwork_operators enable row level security;
revoke all on public.artwork_operators from anon,authenticated;
grant select on public.artwork_operators to authenticated;
create policy "Read own intake membership" on public.artwork_operators
for select to authenticated using (user_id=auth.uid());

create function public.artwork_access() returns boolean language sql stable security definer
set search_path='' as $$
  select public.user_is_catalogue_editor(auth.uid()) and exists (
    select 1 from public.artwork_operators where user_id=auth.uid()
  ) and exists (select 1 from storage.buckets where id='artwork-originals' and public is false)
$$;
revoke all on function public.artwork_access() from public;
grant execute on function public.artwork_access() to authenticated,anon;

create policy "Isolate private artwork" on storage.objects as restrictive
for all to anon,authenticated using (bucket_id <> 'artwork-originals' or public.artwork_access())
with check (bucket_id <> 'artwork-originals' or public.artwork_access());
create policy "Read originals" on storage.objects for select to authenticated
using (bucket_id='artwork-originals' and public.artwork_access());
create policy "Add immutable originals" on storage.objects for insert to authenticated
with check (bucket_id='artwork-originals' and public.artwork_access() and name ~ '^sha256/[a-f0-9]{64}$');

create table public.artwork_intakes (
  fingerprint text primary key check (fingerprint ~ '^[a-f0-9]{64}$'),
  sku text not null check (length(trim(sku)) between 1 and 120),
  product_id uuid references public.products(id) on delete set null,
  files jsonb not null check (jsonb_typeof(files)='array' and jsonb_array_length(files)>0),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid()
);
alter table public.artwork_intakes enable row level security;
revoke all on public.artwork_intakes from anon,authenticated;
grant select,insert(fingerprint,sku,product_id,files) on public.artwork_intakes to authenticated;
create policy "Review private intake" on public.artwork_intakes for select to authenticated using (public.artwork_access());
create policy "Record private intake" on public.artwork_intakes for insert to authenticated with check (public.artwork_access());
