-- Originals never enter the display bucket. Only reviewed derivatives are readable.
insert into storage.buckets(id,name,public,file_size_limit)
values ('editor-surfaces','editor-surfaces',false,8388608);

create table public.artwork_releases (
  fingerprint text primary key references public.artwork_intakes(fingerprint),
  serial_no bigint generated always as identity unique,
  model_key text unique not null default left(replace(gen_random_uuid()::text,'-',''),16),
  layers int[] not null check (cardinality(layers)>0 and 0 < all(layers)),
  chunks text[] not null check (cardinality(chunks)>0),
  category text not null default '其他 Other',
  cards text[] not null default '{}',
  stage text not null default 'review' check (stage in ('review','approved','live')),
  revision int not null default 1,
  changed_by uuid not null default auth.uid(),
  changed_at timestamptz not null default now()
);
alter table public.artwork_releases enable row level security;
revoke all on public.artwork_releases from anon,authenticated;
grant select,insert(fingerprint,layers,chunks) on public.artwork_releases to authenticated;
create policy "Operators review conversions" on public.artwork_releases
for select to authenticated using(public.artwork_access());
create policy "Stage private conversions" on public.artwork_releases
for insert to authenticated with check(public.artwork_access());

create function public.surface_visible(path text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.artwork_releases r where r.stage='live'
    and (path=any(r.chunks) or path=any(r.cards)))
$$;
create policy "Restrict derivative bucket" on storage.objects as restrictive
for all to anon,authenticated using(bucket_id<>'editor-surfaces' or
  public.artwork_access() or public.surface_visible(name))
with check(bucket_id<>'editor-surfaces' or public.artwork_access());
create policy "View released surfaces" on storage.objects for select to anon,authenticated
using(bucket_id='editor-surfaces' and (public.artwork_access() or public.surface_visible(name)));
create policy "Stage immutable surfaces" on storage.objects for insert to authenticated
with check(bucket_id='editor-surfaces' and public.artwork_access() and name ~ '^[0-9a-f]{64}$');

create function public.release_artwork(ids text[], versions int[], action text,
  label text default null, pictures text[] default null) returns void
language plpgsql security definer set search_path='' as $$
declare r public.artwork_releases; i int;
begin
  if public.artwork_access() is not true or auth.uid() is null then raise exception 'Forbidden'; end if;
  if ids is null or cardinality(ids) not between 1 and 100 then raise exception 'Invalid batch'; end if;
  for i in 1..cardinality(ids) loop
    select * into strict r from public.artwork_releases where fingerprint=ids[i] for update;
    if r.revision is distinct from versions[i] then raise exception 'Refresh required'; end if;
    if action='approve' and r.stage<>'live' and cardinality(ids)=1
      and length(trim(label)) between 1 and 60 and cardinality(pictures)=10 then
      r.stage:='approved'; r.category:=trim(label); r.cards:=pictures;
    elsif action='publish' and r.stage='approved' then r.stage:='live';
    elsif action='withdraw' and r.stage='live' then r.stage:='review';
    else raise exception 'Invalid transition'; end if;
    if exists(select from unnest(r.chunks||r.cards) h where h is null or h !~ '^[0-9a-f]{64}$'
      or not exists(select from storage.objects where bucket_id='editor-surfaces' and name=h))
      then raise exception 'Missing derivative'; end if;
    update public.artwork_releases set stage=r.stage,category=r.category,cards=r.cards,
      revision=revision+1,changed_by=auth.uid(),changed_at=now() where fingerprint=ids[i];
  end loop;
end $$;
revoke all on function public.release_artwork from public,anon;
grant execute on function public.release_artwork to authenticated;

-- Explicit projection excludes intake identifiers, SKU, operators and source paths.
create function public.editor_surfaces() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id','A'||serial_no,'key',model_key,'layers',layers,'category',category,
    'chunks',chunks,'cards',cards,'kind','obj','missing',0,'parents','[]'::jsonb,
    'points','[]'::jsonb,'faces',(select sum(n) from unnest(layers) n)
  ) order by serial_no),'[]'::jsonb) from public.artwork_releases where stage='live'
$$;
grant execute on function public.editor_surfaces(), public.surface_visible(text) to anon,authenticated;
notify pgrst,'reload schema';
