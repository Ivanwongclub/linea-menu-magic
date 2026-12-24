-- Existing recipes remain readable. Check the entire submitted snapshot on each write.
create or replace function public.production_check(r jsonb, product uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 k text:=r->>'artwork_key'; pk text; s public.artwork_structures; u record; p jsonb;
 fixed boolean; linked int:=0; locked int:=0;
 finishes constant text[]:=array['WINC-SHINY-LIGHT-GOLD','WINC-BRIGHT-NICKEL','WINC-GUNMETAL','WINC-ROSE-GOLD','WINC-ANTIQUE-BRASS','WINC-ANTIQUE-COPPER','WINC-ANTIQUE-SILVER','WINC-BRUSHED-NICKEL','WINC-MATT-BLACK','WINC-PEARL-NICKEL'];
begin
 select artwork_key into pk from public.products where id=product;
 if pk is not null and pk is distinct from k then raise exception 'Production review: model mismatch';end if;
 if k is null then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended(k,17));
 select * into s from public.artwork_structures where model_key=k;
 if s.groups is null then return null;end if;
 if exists(select from unnest(array['part_colours','part_gradients','part_finishes']) a
   cross join lateral jsonb_object_keys(r->a) z where z !~ '^(0|[1-9][0-9]*)$' or z::int>=s.part_count)
 then raise exception 'Production review: invalid part';end if;
 if exists(select from jsonb_array_elements(r->'hidden_groups') x where jsonb_typeof(x)<>'number' or x::text !~ '^(0|[1-9][0-9]*)$' or x::text::int>=s.part_count)
 then raise exception 'Production review: invalid visibility';end if;
 if exists(select from jsonb_array_elements(r->'layers') l where l#>>'{placement,targetPart}' is not null and
   ((l#>>'{placement,targetPart}') !~ '^(0|[1-9][0-9]*)$' or (l#>>'{placement,targetPart}')::int not between 0 and s.part_count-1))
 then raise exception 'Production review: invalid target';end if;
 for u in
  select g->'policy' as policy,array_agg(i) ids from jsonb_array_elements(s.groups) with ordinality as a(g,n)
  cross join lateral jsonb_array_elements_text(g->'indices') i where g ? 'policy'
  group by g->'policy',case when g#>>'{policy,mode}'='linked' then 0 else n end
 loop
  p:=u.policy;fixed:=p->>'mode'='fixed';
  if fixed then locked:=locked+1;end if;
  if p->>'mode'='linked' then
    linked:=linked+1;
    if (select count(distinct jsonb_build_array(r->'part_colours'->i,r->'part_gradients'->i,
      r->'part_finishes'->i,coalesce((r->'hidden_groups') @> jsonb_build_array(i::int),false))) from unnest(u.ids) i)>1
    then raise exception 'Production review: linked parts differ'; end if;
  end if;
  if fixed or not (p->>'colour')::boolean then
    if coalesce(r->>'base_opacity','1')::numeric<>1 or r->>'base_colour_hex' is not null or r->>'base_gradient' is not null or r->>'base_colour' is not null or r->>'colour_id' is not null
      or (r->'part_colours') ?| u.ids or (r->'part_gradients') ?| u.ids then raise exception 'Production review: colour';end if;
  end if;
  if (fixed or not (p->>'hide')::boolean) and exists(select from jsonb_array_elements_text(r->'hidden_groups') h where h=any(u.ids)) then raise exception 'Production review: visibility';end if;
  if fixed or not (p->>'finish')::boolean then
    if (r->'part_finishes') ?| u.ids or coalesce(r->>'finish_id',finishes[4])<>finishes[4] then raise exception 'Production review: fixed finish';end if;
  elsif exists(select from unnest(u.ids) i where not ((p->'finishes') ? lpad(coalesce(array_position(finishes,coalesce(r->'part_finishes'->>i,r->>'finish_id',finishes[4])),0)::text,2,'0'))) then raise exception 'Production review: finish';end if;
  if (fixed or p->>'mode'='linked' or not (p->>'colour')::boolean or not (p->>'finish')::boolean or jsonb_array_length(p->'finishes')<10)
    and (jsonb_array_length(r->'paint_groups')>0 or jsonb_array_length(r->'zones')>0) then raise exception 'Production review: shared appearance';end if;
  if exists(select from jsonb_array_elements(r->'layers') l where
    ((l#>>'{placement,targetPart}') is null or l#>>'{placement,targetPart}'=any(u.ids))
    and (fixed or not (p->>(case when l->>'kind'='logo' then 'logo' else 'text' end))::boolean))
    then raise exception 'Production review: decoration';end if;
 end loop;
 return jsonb_build_object('revision',s.revision,'linked',linked,'fixed',locked,'parts',s.part_count);
end$$;
revoke all on function public.production_check(jsonb,uuid) from public,anon,authenticated;

create or replace function public.guard_production() returns trigger language plpgsql security definer set search_path='' as $$
declare pid uuid; summary jsonb; existing_key text;
begin
 if tg_table_name='designs' then
  if tg_op='UPDATE' and old.draft_recipe->>'artwork_key' is not null and old.draft_recipe->>'artwork_key' is distinct from new.draft_recipe->>'artwork_key' then raise exception 'Production review: artwork changed';end if;
  if new.draft_recipe is null then return new;end if;
  perform public.production_check(new.draft_recipe,new.product_id);
 else
  select product_id,draft_recipe->>'artwork_key' into pid,existing_key from public.designs where id=new.design_id;
  if tg_table_name='sales_cases' then
    if existing_key is distinct from new.snapshot#>>'{recipe,artwork_key}' then raise exception 'Production review: wrong artwork';end if;
    summary:=public.production_check(new.snapshot->'recipe',pid);
    if summary is not null then new.snapshot:=jsonb_set(new.snapshot,'{production}',summary);end if;
  else
    if existing_key is distinct from new.recipe->>'artwork_key' then raise exception 'Production review: wrong version';end if;
    perform public.production_check(new.recipe,pid);
  end if;
 end if;
 return new;
end$$;
revoke all on function public.guard_production() from public,anon,authenticated;
create trigger guard_design before insert or update of draft_recipe,product_id on public.designs for each row execute function public.guard_production();
create trigger guard_version before insert or update of recipe,design_id on public.design_versions for each row execute function public.guard_production();
create trigger guard_submission before insert on public.sales_cases for each row when (new.design_id is not null) execute function public.guard_production();
