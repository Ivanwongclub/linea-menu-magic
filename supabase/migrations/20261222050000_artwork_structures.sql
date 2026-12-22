-- One layout per immutable display model. Never expose private intake metadata.
create table public.artwork_structures (
 model_key text primary key check(model_key ~ '^[a-f0-9]{16}$'),
 release_key text references public.artwork_releases(model_key) on delete cascade,
 part_count integer not null check(part_count>0),
 revision integer not null check(revision>0),
 groups jsonb,
 changed_at timestamptz not null default now(),
 changed_by uuid default auth.uid() references auth.users(id) on delete set null
);
alter table public.artwork_structures enable row level security;
revoke all on public.artwork_structures from public,anon,authenticated;

create function public.artwork_structure(k text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',s.revision,'count',s.part_count,'groups',s.groups)
 from public.artwork_structures s where s.model_key=k and
 (s.release_key is null or public.artwork_access() or exists(
  select from public.artwork_releases r where r.model_key=k and r.stage='live'))
$$;

create function public.save_artwork_structure(k text, parts integer, expected integer, layout jsonb default null)
returns integer language plpgsql security definer set search_path='' as $$
declare
 rev integer;
 release_id text;
 n integer;
begin
 if not coalesce(public.artwork_access(),false) then raise exception 'Operator required';end if;
 if k is null or k !~ '^[a-f0-9]{16}$' or parts is null or parts<1 or expected is null then raise exception 'Invalid model';end if;
 perform pg_advisory_xact_lock(hashtextextended(k,17));
 select revision into rev from public.artwork_structures where model_key=k;
 if coalesce(rev,0)<>expected then raise exception 'Structure changed';end if;
 select model_key,cardinality(layers) into release_id,n from public.artwork_releases where model_key=k;
 if found and n<>parts then raise exception 'Wrong part count';end if;
 if layout is not null then
   if jsonb_typeof(layout)<>'array' or jsonb_array_length(layout) not between 1 and parts
    or exists(select from jsonb_array_elements(layout) g where
      jsonb_typeof(g->'name') is distinct from 'string' or length(trim(g->>'name')) not between 1 and 60
      or g->>'name' ~ '[[:cntrl:]]' or jsonb_typeof(g->'indices') is distinct from 'array'
      or jsonb_array_length(g->'indices')=0 or (g-'name'-'indices')<>'{}'::jsonb)
    or exists(select from jsonb_array_elements(layout) g group by lower(trim(g->>'name')) having count(*)>1)
   then raise exception 'Invalid groups';end if;
   if (select count(*)<>parts or count(distinct i)<>parts or bool_or(jsonb_typeof(i)<>'number' or
       i::text !~ '^[0-9]+$' or i::text::integer>=parts)
       from jsonb_array_elements(layout) g cross join lateral jsonb_array_elements(g->'indices') i)
   then raise exception 'Each part must occur exactly once';end if;
 end if;
 insert into public.artwork_structures(model_key,release_key,part_count,revision,groups)
 values(k,release_id,parts,expected+1,layout)
 on conflict (model_key) do update set groups=excluded.groups,revision=excluded.revision,
   release_key=excluded.release_key,part_count=excluded.part_count,changed_at=now(),changed_by=auth.uid();
 return expected+1;
end $$;
revoke all on function public.save_artwork_structure(text,integer,integer,jsonb) from public,anon;
grant execute on function public.save_artwork_structure(text,integer,integer,jsonb) to authenticated;
grant execute on function public.artwork_structure(text) to anon,authenticated;
notify pgrst,'reload schema';
