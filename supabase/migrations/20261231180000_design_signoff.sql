-- Only expose the operator's own audit log, never other operators' private layouts.
create function public.production_history() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'at',created_at,'restored',restored_at,'models',
  (select jsonb_agg(jsonb_build_object('key',x->>'key','revision',x->'revision',
    'current',s.revision)) from jsonb_array_elements(prior) x left join public.artwork_structures s on s.model_key=x->>'key'))
  order by created_at desc),'[]')
 from public.production_batches where operator=auth.uid() and public.artwork_access()
$$;
revoke all on function public.production_history() from public,anon;
grant execute on function public.production_history() to authenticated;

alter table public.design_proofs add column back_view text, add column side_view text;
create function public.attach_design_views(d uuid,stamp_at timestamptz,front_image text,back_image text,side_image text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if exists(select from unnest(array[back_image,side_image]) x where x is null or length(x) not between 100 and 160000
    or x !~ '^data:image/jpeg;base64,[a-zA-Z0-9+/]+=*$') then raise exception 'Invalid image';end if;
 perform public.attach_design_proof(d,stamp_at,front_image);
 update public.design_proofs set back_view=back_image,side_view=side_image where design_id=d;
 return true;
end$$;
revoke all on function public.attach_design_views(uuid,timestamptz,text,text,text) from public,anon;
grant execute on function public.attach_design_views(uuid,timestamptz,text,text,text) to authenticated;

-- A single-image client must never retain other views from a previous edit.
create function public.clear_proof_angles() returns trigger language plpgsql set search_path='' as $$
begin new.back_view:=null;new.side_view:=null;return new;end$$;
create trigger clear_angles before update of image on public.design_proofs for each row execute function public.clear_proof_angles();

create function public.freeze_design_submission() returns trigger language plpgsql security definer set search_path='' as $$
declare images jsonb; item text; labels jsonb;
begin
 if new.snapshot is null then return new;end if;
 -- Preserve the customer's linked-unit label alongside the physical group name.
 if jsonb_typeof(new.snapshot->'details')='array' then
   select jsonb_object_agg(g->>'name',g#>>'{policy,link}') into labels
   from public.artwork_structures s cross join lateral jsonb_array_elements(s.groups) g
   where s.model_key=new.snapshot#>>'{recipe,artwork_key}' and g#>>'{policy,mode}'='linked';
   if labels is not null then
     new.snapshot:=jsonb_set(new.snapshot,'{details}',(select jsonb_agg(
       case when labels ? (d->>'group') and labels->>(d->>'group')<>d->>'group' then
          d||jsonb_build_object('group',(labels->>(d->>'group'))||' / '||(d->>'group'))
        else d end order by n) from jsonb_array_elements(new.snapshot->'details') with ordinality x(d,n)));
   end if;
 end if;
 select item_code into item from public.products where id=(new.snapshot->>'product_id')::uuid;
 select jsonb_build_object('back',back_view,'side',side_view) into images from public.design_proofs
 where design_id=new.design_id and stamp=(new.snapshot->>'updated')::timestamptz
 and image=new.snapshot->>'proof' and recipe_hash=md5((new.snapshot->'recipe')::text) and back_view is not null;
 new.snapshot:=new.snapshot||jsonb_build_object('angles',images,'code',item,'proofVersion',gen_random_uuid());
 return new;
end$$;
create trigger zz_freeze_submission before insert on public.sales_cases for each row when(new.design_id is not null) execute function public.freeze_design_submission();

-- Capture the acceptance against the submitted snapshot, independent of the buyer's editable draft.
create or replace function public.sales_action(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare c public.sales_cases; proof_ref text;
begin
 select * into c from public.sales_cases t where t.id=(p->>'id')::uuid and public.case_visible(t) for update;
 if not found then raise insufficient_privilege;end if;
 if p->>'action'='accept' and c.snapshot is not null then
   proof_ref:=coalesce(c.snapshot->>'proofVersion',c.id::text);
   if p->>'confirmedDesign' is distinct from proof_ref or p->>'confirmedQuote' is distinct from c.draft->>'number' then
    raise exception 'Design confirmation required';end if;
 end if;
 perform public.sales_action_internal(p);
 if proof_ref is not null then
   update public.sales_cases set snapshot=snapshot||jsonb_build_object('signoff',jsonb_build_object(
     'at',now(),'design',proof_ref,'quote',c.draft->'number','terms',c.draft))
     where id=c.id and state='accepted';
 end if;
end$$;
create function public.protect_design_signoff() returns trigger language plpgsql set search_path='' as $$
begin
 if old.snapshot ? 'signoff' and (new.snapshot is distinct from old.snapshot or new.draft is distinct from old.draft
  or new.revision is distinct from old.revision or new.quantity is distinct from old.quantity or new.requested_items is distinct from old.requested_items)
 then raise exception 'Confirmed design is locked';end if;
 if old.snapshot is not null and (new.snapshot-'signoff') is distinct from (old.snapshot-'signoff') then
  raise exception 'Submitted design is locked';end if;
 return new;
end$$;
create trigger protect_signoff before update on public.sales_cases for each row execute function public.protect_design_signoff();
create function public.link_order_proof() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.sales_cases;
begin
 select * into strict c from public.sales_cases where id=new.case_id;
 if c.snapshot ? 'proofVersion' and not (c.snapshot ? 'signoff') then raise exception 'Design confirmation required';end if;
 if c.snapshot ? 'signoff' then
  if c.snapshot#>>'{signoff,quote}' is distinct from new.payload->>'number' then raise exception 'Quote changed';end if;
  new.payload:=new.payload||jsonb_build_object('designVersion',c.snapshot#>>'{signoff,design}','quoteNumber',c.snapshot#>'{signoff,quote}');
 end if;
 return new;
end$$;
create trigger link_order_proof before insert on public.sales_events for each row when(new.kind='ordered') execute function public.link_order_proof();
notify pgrst,'reload schema';
