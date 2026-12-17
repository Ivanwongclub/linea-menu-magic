-- Only new intakes enter the queue. The historical catalogue remains untouched.
create table public.artwork_jobs(
  fingerprint text primary key references public.artwork_intakes,
  family text not null,
  edition int not null,
  state text not null default 'queued' check(state in ('queued','working','failed','done')),
  attempts int not null default 0,
  lease uuid, deadline timestamptz,
  note text, report jsonb, created_at timestamptz not null default now(),
  unique(family,edition)
);
alter table public.artwork_jobs enable row level security;
revoke all on public.artwork_jobs from public,anon,authenticated;
grant select on public.artwork_jobs to authenticated;
create policy "Operator job list" on public.artwork_jobs for select to authenticated using(public.artwork_access());
revoke insert(fingerprint,layers,chunks) on public.artwork_releases from authenticated;

create function public.queue_intake() returns trigger language plpgsql security definer set search_path='' as $$
declare group_id text:=lower(trim(new.sku));
begin
  perform pg_advisory_xact_lock(hashtextextended(group_id,1));
  insert into public.artwork_jobs(fingerprint,family,edition)
    select new.fingerprint,group_id,coalesce(max(edition),0)+1 from public.artwork_jobs where family=group_id;
  return new;
end $$;
create trigger queue_artwork after insert on public.artwork_intakes for each row execute function public.queue_intake();

create function public.retry_artwork(item text) returns void language plpgsql security definer set search_path='' as $$
begin
  if public.artwork_access() is not true then raise exception 'Forbidden'; end if;
  update public.artwork_jobs set state='queued',attempts=0,note=null where fingerprint=item and state='failed';
  if not found then raise exception 'Refresh required'; end if;
end $$;
revoke all on function public.retry_artwork from public,anon;
grant execute on function public.retry_artwork to authenticated;

-- Dedicated NOLOGIN role, used only by the internal converter. It cannot publish.
create role winc_converter nologin noinherit;
grant winc_converter to authenticator,supabase_storage_admin;
grant usage on schema public,storage to winc_converter;
grant select,insert on storage.objects to winc_converter;
grant select on storage.buckets to winc_converter;
create function public.active_source(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.artwork_jobs j join public.artwork_intakes i using(fingerprint)
 where j.state='working' and j.deadline>now() and path='sha256/'||(i.files->0->>'sha'))
$$;
revoke all on function public.active_source from public,anon,authenticated;
grant execute on function public.active_source to winc_converter;
create policy "Read leased input" on storage.objects for select to winc_converter
 using((bucket_id='artwork-originals' and public.active_source(name)) or bucket_id='editor-surfaces');
create policy "Write derived geometry" on storage.objects for insert to winc_converter
 with check(bucket_id='editor-surfaces' and name ~ '^[0-9a-f]{64}$');

create function public.take_artwork() returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.artwork_jobs;
begin
  update public.artwork_jobs set state='failed',note='timeout' where state='working' and deadline<now() and attempts>=3;
  select * into job from public.artwork_jobs where state='queued' or (state='working' and deadline<now() and attempts<3)
    order by created_at for update skip locked limit 1;
  if not found then return null; end if;
  update public.artwork_jobs set state='working',deadline=now()+interval '12 minutes',
    attempts=attempts+1,lease=gen_random_uuid() where fingerprint=job.fingerprint returning * into job;
  return (select jsonb_build_object('lease',job.lease,'asset',files->0,'sku',sku) from public.artwork_intakes where fingerprint=job.fingerprint);
end $$;
create function public.finish_artwork(ticket uuid,result jsonb) returns void language plpgsql security definer set search_path='' as $$
declare j public.artwork_jobs; hashes text[];
begin
  select * into strict j from public.artwork_jobs where lease=ticket and state='working' and deadline>now() for update;
  if result ? 'failure' then
    update public.artwork_jobs set state=case when result->>'failure'='network' and attempts<3 then 'queued' else 'failed' end,
      note=left(result->>'failure',60),lease=null where fingerprint=j.fingerprint;
    return;
  end if;
  hashes:=array(select jsonb_array_elements_text(result->'chunks'));
  if exists(select from unnest(hashes) h where not exists(select from storage.objects where bucket_id='editor-surfaces' and name=h))
    then raise exception 'Missing geometry'; end if;
  insert into public.artwork_releases(fingerprint,layers,chunks,category,changed_by)
    select j.fingerprint,array(select jsonb_array_elements_text(result->'layers')::int),hashes,
      result->'report'->>'category',created_by from public.artwork_intakes where fingerprint=j.fingerprint;
  update public.artwork_jobs set state='done',lease=null,note=null,report=result->'report' where fingerprint=j.fingerprint;
end $$;
revoke all on function public.take_artwork(),public.finish_artwork(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.take_artwork(),public.finish_artwork(uuid,jsonb) to winc_converter;

-- Replace the current SKU atomically. An archived edition retains its immutable key.
alter table public.artwork_releases drop constraint artwork_releases_stage_check;
alter table public.artwork_releases add constraint artwork_releases_stage_check check(stage in ('review','approved','live','archived'));
create function public.switch_edition() returns trigger language plpgsql security definer set search_path='' as $$
declare group_id text;
begin
  select family into group_id from public.artwork_jobs where fingerprint=new.fingerprint;
  if group_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(group_id,1));
  if new.stage='live' then
    update public.artwork_releases r set stage='archived',revision=r.revision+1,changed_at=now(),changed_by=auth.uid()
      from public.artwork_jobs j where j.fingerprint=r.fingerprint and j.family=group_id
      and r.fingerprint<>new.fingerprint and r.stage='live';
  elsif old.stage='live' and new.stage='review' then new.stage:='archived';
  end if;
  return new;
end $$;
create trigger switch_edition before update of stage on public.artwork_releases for each row execute function public.switch_edition();

-- Snapshot actual references before withdrawal. Adding a key to a draft later cannot unlock it.
create table public.artwork_pins(model_key text not null, design_id uuid not null, primary key(model_key,design_id));
alter table public.artwork_pins enable row level security;
revoke all on public.artwork_pins from public,anon,authenticated;
create function public.pin_edition() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.stage='live' and new.stage='archived' then
    insert into public.artwork_pins
      select old.model_key,d.id from public.designs d where d.draft_recipe->>'artwork_key'=old.model_key
      or exists(select from public.design_versions v where v.design_id=d.id and v.recipe->>'artwork_key'=old.model_key)
      on conflict do nothing;
  end if;
  return new;
end $$;
create trigger pin_edition after update of stage on public.artwork_releases for each row execute function public.pin_edition();

-- An old design may load its pinned geometry. Archived versions never enter the public picker.
create function public.pinned_artwork(k text) returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(
    select 1 from public.designs d join public.artwork_pins p on p.design_id=d.id and p.model_key=k where (d.owner_id=auth.uid() or public.user_is_designer_staff(auth.uid())
      or public.user_has_design_share(auth.uid(),d.id))
    and (d.draft_recipe->>'artwork_key'=k or exists(select from public.design_versions v
      where v.design_id=d.id and v.recipe->>'artwork_key'=k)))
$$;
create or replace function public.surface_visible(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.artwork_releases r where (path=any(r.chunks) or path=any(r.cards))
   and (r.stage='live' or (r.stage in ('approved','archived') and public.pinned_artwork(r.model_key))))
$$;
create function public.saved_surface(k text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id','A'||serial_no,'key',model_key,'layers',layers,'category',category,
   'chunks',chunks,'cards',cards,'kind','obj','missing',0,'parents','[]'::jsonb,'points','[]'::jsonb,
   'faces',(select sum(n) from unnest(layers) n))
 from public.artwork_releases where model_key=k and stage in ('approved','archived') and public.pinned_artwork(k)
$$;
revoke all on function public.saved_surface(text),public.pinned_artwork(text) from public,anon,authenticated;
grant execute on function public.saved_surface(text) to authenticated;
notify pgrst,'reload schema';
