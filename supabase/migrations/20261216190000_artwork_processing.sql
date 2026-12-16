-- Display assets have no product SKU until a factory mapping is approved.
-- Keep rules separate and keyed by content rather than a catalogue row number.
create table public.artwork_processing (
  model_key text not null check (model_key ~ '^[a-f0-9]{16}$'),
  stage text not null check (stage in ('draft','live')),
  revision integer not null check (revision>0),
  rules jsonb not null check (jsonb_typeof(rules)='object' and rules ? 'areas'
    and jsonb_typeof(rules->'areas')='array' and jsonb_array_length(rules->'areas')<=64),
  primary key(model_key,stage),
  check(stage='draft' or (rules ?& array['minText','sizeMm','margin'] and
    jsonb_typeof(rules->'minText')='number' and jsonb_typeof(rules->'sizeMm')='number' and
    jsonb_typeof(rules->'margin')='number' and (rules->>'minText')::numeric between .1 and 50
    and (rules->>'sizeMm')::numeric between 1 and 500 and (rules->>'margin')::numeric between .5 and 20))
);
alter table public.artwork_processing enable row level security;
revoke all on public.artwork_processing from public,anon,authenticated;
grant select on public.artwork_processing to anon,authenticated;
grant insert,update(rules,revision) on public.artwork_processing to authenticated;
create policy "Display released settings" on public.artwork_processing for select
  using(stage='live' or public.artwork_access());
create policy "Operators create settings" on public.artwork_processing for insert
  to authenticated with check(public.artwork_access());
create policy "Operators revise settings" on public.artwork_processing for update
  to authenticated using(public.artwork_access()) with check(public.artwork_access());

create function public.check_artwork_processing() returns trigger language plpgsql
set search_path='' as $$
begin
  if new.revision <> (case when tg_op='INSERT' then 1 else old.revision+1 end) then
    raise exception 'Stale artwork revision';
  end if;
  if new.stage='live' then
    perform 1 from public.artwork_processing where model_key=new.model_key
      and stage='draft' and rules=new.rules for update;
    if not found then raise exception 'Save and review draft before release'; end if;
  end if;
  return new;
end $$;
create trigger check_artwork_processing before insert or update on public.artwork_processing
  for each row execute function public.check_artwork_processing();
