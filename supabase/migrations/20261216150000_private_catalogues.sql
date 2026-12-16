-- Immutable review snapshots. Never expose supplier names through public products.
create table public.artwork_catalogues (
  digest text primary key check (digest ~ '^[a-f0-9]{64}$'),
  cards jsonb not null check (jsonb_typeof(cards)='array' and jsonb_array_length(cards) between 1 and 2000
    and octet_length(cards::text) <= 8388608),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid()
);
alter table public.artwork_catalogues enable row level security;
revoke all on public.artwork_catalogues from anon,authenticated;
grant select,insert(digest,cards) on public.artwork_catalogues to authenticated;
create policy "Review supplier catalogues" on public.artwork_catalogues for select to authenticated
  using (public.artwork_access());
create policy "Add supplier catalogue" on public.artwork_catalogues for insert to authenticated
  with check (public.artwork_access());
