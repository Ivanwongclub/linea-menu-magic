-- Apply the original brand and the current product boundary even to pre-artwork designs.
create function public.history_scope(b uuid, product uuid, model text)
returns boolean language sql stable security definer set search_path='' as $$
  select public.user_is_catalogue_editor(auth.uid()) or (
    public.catalogue_access(b) and public.design_model_access(model)
    and (product is null or exists (
      select from public.products p where p.id=product and public.catalogue_access(p.brand_id)
    )))
$$;

create policy history_design_scope on public.designs as restrictive for all to authenticated
 using (public.history_scope(brand_id,product_id,draft_recipe->>'artwork_key'))
 with check (public.history_scope(brand_id,product_id,draft_recipe->>'artwork_key'));

create policy history_versions on public.design_versions as restrictive for all to authenticated
 using (exists(select from public.designs d where d.id=design_id)
        and public.design_model_access(recipe->>'artwork_key'));
create policy history_quotes on public.design_quotes as restrictive for all to authenticated
 using (exists(select from public.design_versions v where v.id=design_version_id and v.design_id=design_quotes.design_id));
create policy history_shares on public.design_shares as restrictive for select to authenticated
 using (exists(select from public.designs d where d.id=design_id));

-- Keep private logo rows and the underlying objects in the same scope.
create policy history_assets on public.design_assets as restrictive for all to authenticated
 using (public.catalogue_access(brand_id) or public.user_is_designer_staff(auth.uid()))
 with check ((public.catalogue_access(brand_id) and split_part(storage_path,'/',1) in (auth.uid()::text,brand_id::text))
             or public.user_is_designer_staff(auth.uid()));

create function public.history_file_allowed(path text) returns boolean
language sql stable security definer set search_path='' as $$
 select public.user_is_designer_staff(auth.uid()) or (
   (split_part(path,'/',1)=auth.uid()::text or exists(
     select from public.brands b where b.id::text=split_part(path,'/',1) and public.catalogue_access(b.id)))
   and not exists(select from public.design_assets a where a.storage_path=path and not public.catalogue_access(a.brand_id))
 )
$$;
create index if not exists history_asset_paths on public.design_assets(storage_path);
create policy history_files on storage.objects as restrictive for all to authenticated
 using (bucket_id <> 'design-uploads' or public.history_file_allowed(name))
 with check (bucket_id <> 'design-uploads' or public.history_file_allowed(name));

-- Remember the submission brand independently of later changes to the saved design.
alter table public.sales_cases add column submission_brand uuid;
update public.sales_cases c set submission_brand=d.brand_id from public.designs d where d.id=c.design_id;
update public.sales_cases c set submission_brand=p.brand_id from public.products p
 where c.submission_brand is null and p.id::text=c.snapshot->>'product_id';

create or replace function public.guard_case_design() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.design_id is not null then
   select brand_id into strict new.submission_brand from public.designs where id=new.design_id and owner_id=auth.uid();
   if not public.history_scope(new.submission_brand,(new.snapshot->>'product_id')::uuid,new.snapshot->'recipe'->>'artwork_key')
     then raise insufficient_privilege; end if;
 end if;
 return new;
end $$;

create function public.case_visible(c public.sales_cases) returns boolean
language sql stable set search_path='' as $$
 select c.snapshot is null or public.history_scope(c.submission_brand,(c.snapshot->>'product_id')::uuid,c.snapshot->'recipe'->>'artwork_key')
$$;
revoke all on function public.case_visible(public.sales_cases) from public;

-- Scope before pagination, preserving the buyer, guest and staff checks.

create or replace function public.sales_inbox(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  uid uuid:=auth.uid(); staff boolean:=coalesce((p->>'staff')::boolean,false);
  k uuid:=nullif(p->>'key','')::uuid;
  requested uuid:=nullif(p->>'id','')::uuid;
  q text:=left(lower(trim(coalesce(p->>'search',''))),150);
  rows_json jsonb;
begin
  if staff and not (public.user_is_catalogue_editor(uid) and exists(select 1 from public.sales_staff where user_id=uid))
    then raise exception 'Sales access required';end if;
  select coalesce(jsonb_agg(
    jsonb_build_object('id',r.id,'ref','WC-'||r.ref,'subject',r.subject,'product',r.product,'design',r.design_id,
      'name',r.snapshot->>'name','quantity',r.quantity,'contact',r.contact,'guest',r.guest,
      'state',case when not staff and r.state in ('draft','approved') then 'open' else r.state end,
      'version',r.version,'revision',r.revision,'created',r.created_at,'updated',r.updated_at,
      'assigned',case when staff then r.assigned end)
    || case when requested is null then '{}'::jsonb else jsonb_build_object(
      'message',r.message,'snapshot',r.snapshot,'draft',case when staff then r.draft end,
      'events',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'kind',e.kind,'at',e.created_at,
        'by',case when staff then coalesce(a.label,'Customer') when e.kind in ('submitted','accept','decline','revise','message') then 'You' else 'WINC' end,
        'data',e.payload,'delivery',case when staff and n.event_id is not null then
          case when n.delivered is not null then 'sent' when n.last_error is not null then 'failed' else 'queued' end end)
        order by e.id),'[]'::jsonb) from public.sales_events e left join public.sales_staff a on e.actor=a.user_id
        left join public.sales_notifications n on e.id=n.event_id where e.case_id=r.id and (staff or not e.internal))
    ) end order by r.updated_at desc,r.ref desc),'[]'::jsonb) into rows_json
  from (select * from public.sales_cases c
    where public.case_visible(c) and (staff or (k is null and c.buyer=uid) or (c.guest and c.request_key=k))
    and (requested is null or c.id=requested)
    and (requested is not null or (
      (coalesce(p->>'status','')='' or (case when not staff and c.state in ('draft','approved') then 'open' else c.state end)=p->>'status')
      and (not staff or coalesce(p->>'mine','')<>'yes' or c.assigned=uid)
      and (q='' or strpos(lower(concat_ws(' ','WC-'||c.ref,c.contact->>'name',c.contact->>'email',c.contact->>'company',c.product,c.snapshot->>'name',c.message)),q)>0)))
    order by c.updated_at desc,c.ref desc limit 31 offset greatest(0,coalesce((p->>'offset')::int,0))) r;
  return jsonb_build_object('items',rows_json,'staff',case when staff then
    (select jsonb_agg(jsonb_build_object('id',user_id,'label',label) order by label) from public.sales_staff where public.user_is_catalogue_editor(user_id)) end,
    'approve',staff and exists(select from public.sales_staff where user_id=uid and can_approve));
end $$;
drop function public.sales_inbox_internal(jsonb);
create or replace function public.sales_action(p jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.sales_cases c where c.id=(p->>'id')::uuid and public.case_visible(c) for update;
 if not found then raise insufficient_privilege; end if;
 perform public.sales_action_internal(p);
end $$;
notify pgrst,'reload schema';
