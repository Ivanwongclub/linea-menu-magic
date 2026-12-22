-- Derive the work queue from activity. Assigning an owner or adding private notes
-- must not silently push the customer's deadline forward.
create index sales_followup_activity on public.sales_events(case_id,id desc)
 where kind in ('submitted','message','revise','reply','sent','schedule','complete');

create function public.sales_queue(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 today date:=(now() at time zone 'Asia/Hong_Kong')::date;
 q text:=left(lower(trim(coalesce(p->>'search',''))),150);
 result jsonb;
begin
 if not public.sales_access() then raise exception 'Sales access required'; end if;
 with base as (
   select c.id,c.ref,c.contact,c.state,c.assigned,c.subject,c.updated_at,c.product,c.version,
     case when c.state='sent' then (c.draft->>'until')::date end as expiry,
     case when c.state not in ('accepted','declined','closed') then
       case when e.kind='schedule' then (e.payload->>'date')::date
            when e.kind in ('submitted','message','revise') then (e.created_at at time zone 'Asia/Hong_Kong')::date+1
            when e.kind='sent' then greatest((e.created_at at time zone 'Asia/Hong_Kong')::date,(c.draft->>'until')::date-3)
       end end as due
   from public.sales_cases c
   left join lateral (select kind,payload,created_at from public.sales_events where case_id=c.id
      and kind in ('submitted','message','revise','reply','sent','schedule','complete') order by id desc limit 1) e on true
   where (coalesce(p->>'mine','')<>'yes' or c.assigned=auth.uid())
     and (coalesce(p->>'status','')='' or c.state=p->>'status')
     and (q='' or strpos(lower(concat_ws(' ','WC-'||c.ref,c.contact->>'name',c.contact->>'email',c.contact->>'company',c.product,c.snapshot->>'name',c.message)),q)>0)
 ), work as (
   select *, array_remove(array['all',case when due<today then 'late' when due=today then 'today' end,
      case when expiry<today then 'expired' when expiry<=today+3 then 'soon' end,
      case when assigned is null and state not in ('closed','accepted','declined') then 'free' end],null) as tags
   from base
 ), page as (
   select * from work where coalesce(p->>'queue','all')=any(tags)
   order by due asc nulls last,expiry asc nulls last,updated_at desc,ref desc
   limit 31 offset greatest(0,coalesce((p->>'offset')::integer,0))
 )
 select jsonb_build_object('counts',(select jsonb_object_agg(tag,n) from
   (select tag,count(*) n from work cross join lateral unnest(tags) tag group by tag) x),
   'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'ref','WC-'||ref,'contact',contact,
    'assigned',assigned,'subject',subject,'state',state,'product',product,'updated',updated_at,'version',version,
    'due',due,'expiry',expiry,'tags',tags) order by due asc nulls last,expiry asc nulls last,updated_at desc,ref desc)
   from page),'[]'::jsonb)) into result;
 return result;
end $$;

create function public.sales_followup(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
 r public.sales_cases; due date:=(p->>'date')::date; act text:=p->>'action';
 today date:=(now() at time zone 'Asia/Hong_Kong')::date;
begin
 if not public.sales_access() then raise exception 'Sales access required';end if;
 select * into r from public.sales_cases where id=(p->>'id')::uuid for update;
 if not found or r.assigned is distinct from auth.uid() or r.buyer=auth.uid()
   or r.state in ('accepted','declined','closed') then raise exception 'Action unavailable'; end if;
 if r.version is distinct from (p->>'version')::integer then raise exception 'Case changed';end if;
 if coalesce(act,'') not in ('schedule','complete') or (act='schedule' and
    (due is null or due not between today and today+3650)) then raise exception 'Invalid follow-up';end if;
 insert into public.sales_events(case_id,actor,kind,internal,payload) values(r.id,auth.uid(),act,true,
   case when act='schedule' then jsonb_build_object('date',due,'text','Follow up on '||to_char(due,'YYYY-MM-DD')) else '{}'::jsonb end);
 update public.sales_cases set version=version+1,updated_at=now() where id=r.id;
end $$;
revoke all on function public.sales_queue(jsonb),public.sales_followup(jsonb) from public,anon;
grant execute on function public.sales_queue(jsonb),public.sales_followup(jsonb) to authenticated;
notify pgrst,'reload schema';
