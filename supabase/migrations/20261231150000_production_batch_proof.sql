create table public.production_batches(
 id uuid primary key default gen_random_uuid(), operator uuid not null default auth.uid(),
 created_at timestamptz not null default now(), prior jsonb not null, restored_at timestamptz
);
alter table public.production_batches enable row level security;
revoke all on public.production_batches from public,anon,authenticated;

create function public.production_batch(changes jsonb default null, restore_id uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare x jsonb; s public.artwork_structures; history jsonb:='[]'; result uuid;
begin
 if auth.uid() is null or not coalesce(public.artwork_access(),false) then raise exception 'Operator required';end if;
 if restore_id is not null then
  select prior into strict changes from public.production_batches
   where id=restore_id and operator=auth.uid() and restored_at is null for update;
 end if;
 if changes is null or jsonb_array_length(changes) not between 1 and 1000 or
   (select count(distinct item->>'key') from jsonb_array_elements(changes) item)<>jsonb_array_length(changes)
 then raise exception 'Invalid batch';end if;
 for x in select value from jsonb_array_elements(changes) order by value->>'key' loop
  perform pg_advisory_xact_lock(hashtextextended(x->>'key',17));
  select * into strict s from public.artwork_structures where model_key=x->>'key' for update;
  if s.revision is distinct from (x->>'revision')::int or s.groups is null or jsonb_typeof(x->'layout') is distinct from 'array'
  then raise exception 'Structure changed';end if;
  if (select jsonb_agg(g-'policy' order by n) from jsonb_array_elements(s.groups) with ordinality a(g,n))
    is distinct from (select jsonb_agg(g-'policy' order by n) from jsonb_array_elements(x->'layout') with ordinality a(g,n))
  then raise exception 'Structure changed';end if;
  if restore_id is null and exists(select from jsonb_array_elements(s.groups) with ordinality a(g,n)
   where g ? 'policy' and g is distinct from (x->'layout')->(n::int-1)) then raise exception 'Existing rules protected';end if;
  perform public.save_artwork_structure(s.model_key,s.part_count,s.revision,x->'layout');
  history:=history||jsonb_build_array(jsonb_build_object('key',s.model_key,'revision',s.revision+1,'layout',s.groups));
 end loop;
 if restore_id is null then
  insert into public.production_batches(prior) values(history) returning id into result;
  return result;
 end if;
 update public.production_batches set restored_at=now() where id=restore_id;
 return restore_id;
end$$;
revoke all on function public.production_batch(jsonb,uuid) from public,anon;
grant execute on function public.production_batch(jsonb,uuid) to authenticated;

-- Only the owner may attach a compressed proof to their own current saved design.
create table public.design_proofs(
 design_id uuid primary key references public.designs(id) on delete cascade,
 stamp timestamptz not null, image text not null, recipe_hash text not null
);
alter table public.design_proofs enable row level security;
revoke all on public.design_proofs from public,anon,authenticated;
create function public.attach_design_proof(d uuid,stamp_at timestamptz,photo text)
returns boolean language plpgsql security definer set search_path='' as $$
declare r public.designs;
begin
 select * into strict r from public.designs where id=d and owner_id=auth.uid() and draft_updated_at=stamp_at for update;
 if length(photo) not between 100 and 160000 or photo !~ '^data:image/jpeg;base64,[a-zA-Z0-9+/]+=*$' then raise exception 'Invalid proof';end if;
 perform public.production_check(r.draft_recipe,r.product_id);
 insert into public.design_proofs values(d,stamp_at,photo,md5(r.draft_recipe::text))
 on conflict(design_id) do update set stamp=excluded.stamp,image=excluded.image,recipe_hash=excluded.recipe_hash;
 return true;
end$$;
revoke all on function public.attach_design_proof(uuid,timestamptz,text) from public,anon;
grant execute on function public.attach_design_proof(uuid,timestamptz,text) to authenticated;
create function public.snapshot_production_detail() returns trigger language plpgsql security definer set search_path='' as $$
declare img text; details jsonb; r jsonb:=new.snapshot->'recipe';
begin
 select image into img from public.design_proofs where design_id=new.design_id and stamp=(new.snapshot->>'updated')::timestamptz and recipe_hash=md5(r::text);
 if img is not null then new.snapshot:=jsonb_set(new.snapshot,'{proof}',to_jsonb(img));end if;
 select jsonb_agg(jsonb_build_object('group',label,'finish',finish,'colour',colour,'qty',qty) order by label,finish,colour) into details from (
  select g->>'name' label, coalesce(r->'part_finishes'->>i,r->>'finish_id') finish,
   coalesce(r->'part_colours'->>i,r->>'base_colour_hex') colour,count(*) qty
  from public.artwork_structures s cross join lateral jsonb_array_elements(s.groups) g
  cross join lateral jsonb_array_elements_text(g->'indices') i
  where s.model_key=r->>'artwork_key' and not coalesce((r->'hidden_groups') @> jsonb_build_array(i::int),false)
  group by 1,2,3) visible;
 if details is not null then new.snapshot:=jsonb_set(new.snapshot,'{details}',details);end if;
 return new;
end$$;
revoke all on function public.snapshot_production_detail() from public,anon,authenticated;
create trigger snapshot_production before insert on public.sales_cases for each row when(new.design_id is not null) execute function public.snapshot_production_detail();
