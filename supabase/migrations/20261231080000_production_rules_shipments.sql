create table public.production_presets (
 kind text not null check(kind in ('type','template')),
 name text not null check(length(btrim(name)) between 1 and 50),
 config jsonb not null default '{}' check(jsonb_typeof(config)='object' and length(config::text)<=4000),
 primary key(kind,name)
);
alter table public.production_presets enable row level security;
revoke all on public.production_presets from public,anon,authenticated;
grant select,insert,update,delete on public.production_presets to authenticated;
create policy production_operators on public.production_presets for all to authenticated
 using(public.artwork_access()) with check(public.artwork_access());

create or replace function public.save_artwork_structure(k text, parts integer, expected integer, layout jsonb default null)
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
      or jsonb_array_length(g->'indices')=0 or (g ? 'partType' and coalesce(g->>'partType','') not in ('gem','metal','trim')) or (g-'name'-'indices'-'partType'-'customType'-'policy')
      <> '{}'::jsonb or (g ? 'customType' and (g ? 'partType' or jsonb_typeof(g->'customType')<>'string' or length(trim(g->>'customType')) not between 1 and 50))
      or (g ? 'policy' and (jsonb_typeof(g->'policy')<>'object' or length((g->'policy')::text)>2000
        or coalesce(g->'policy'->>'mode','') not in ('free','linked','fixed')
        or (g->'policy'->>'mode'='linked' and length(trim(coalesce(g->'policy'->>'link',''))) not between 1 and 50)
        or jsonb_typeof(g->'policy'->'finishes') is distinct from 'array'
        or exists(select from jsonb_array_elements_text(g->'policy'->'finishes') f where f !~ '^(0[1-9]|10)$')
        or exists(select from unnest(array['colour','finish','text','logo','hide']) k1 where jsonb_typeof(g->'policy'->k1) is distinct from 'boolean')))
      or (g-'name'-'indices'-'partType'-'customType'-'policy')<>'{}'::jsonb)
    or exists(select from jsonb_array_elements(layout) g group by lower(trim(g->>'name')) having count(*)>1)
   then raise exception 'Invalid groups';end if;
   if exists(select from jsonb_array_elements(layout) g where g->'policy'->>'mode'='linked'
     group by g->'policy'->>'link' having count(distinct g->'policy')>1)
     then raise exception 'Conflicting link permissions'; end if;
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

create or replace function public.sales_queue(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 today date:=(now() at time zone 'Asia/Hong_Kong')::date;
 q text:=left(lower(trim(coalesce(p->>'search',''))),150);
 result jsonb;
begin
 if not public.sales_access() then raise exception 'Sales access required'; end if;
 with base as (
   select progress.kind as order_stage,progress.payload->>'text' as order_no,
     progress.payload->>'eta' as eta,progress.payload->>'tracking' as tracking,c.id,c.ref,c.contact,c.state,c.assigned,c.subject,c.updated_at,c.product,c.version,
     case when c.state='sent' then (c.draft->>'until')::date end as expiry,
     case when c.state not in ('accepted','declined','closed') then
       case when e.kind='schedule' then (e.payload->>'date')::date
            when e.kind in ('submitted','message','revise') then (e.created_at at time zone 'Asia/Hong_Kong')::date+1
            when e.kind='sent' then greatest((e.created_at at time zone 'Asia/Hong_Kong')::date,(c.draft->>'until')::date-3)
       end end as due
   from public.sales_cases c
   left join lateral (select kind,payload,created_at from public.sales_events where case_id=c.id
      and kind in ('submitted','message','revise','reply','sent','schedule','complete') order by id desc limit 1) e on true
   left join lateral (select kind,payload from public.sales_events where case_id=c.id
     and kind in ('ordered','production','partial','shipped','fulfilled') order by id desc limit 1) progress on true
   where public.case_visible(c) and (coalesce(p->>'mine','')<>'yes' or c.assigned=auth.uid())
     and (coalesce(p->>'status','')='' or c.state=p->>'status')
     and (q='' or strpos(lower(concat_ws(' ','WC-'||c.ref,progress.payload->>'text',progress.payload->>'tracking',c.contact->>'name',c.contact->>'email',c.contact->>'company',c.product,c.snapshot->>'name',c.message)),q)>0)
 ), work as (
   select *, array_remove(array['all',case when order_stage in ('ordered','production','partial') and eta::date<=today+3 then 'delivery' end,case when order_stage is not null then 'orders' end,case when due<today then 'late' when due=today then 'today' end,
      case when expiry<today then 'expired' when expiry<=today+3 then 'soon' end,
      case when assigned is null and state not in ('closed','accepted','declined') then 'free' end],null) as tags
   from base
 ), page as (
   select * from work where coalesce(p->>'queue','all')=any(tags)
   order by case when p->>'queue'='delivery' then eta end asc nulls last,due asc nulls last,expiry asc nulls last,updated_at desc,ref desc
   limit 31 offset greatest(0,coalesce((p->>'offset')::integer,0))
 )
 select jsonb_build_object('counts',(select jsonb_object_agg(tag,n) from
   (select tag,count(*) n from work cross join lateral unnest(tags) tag group by tag) x),
   'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'ref','WC-'||ref,'contact',contact,
    'assigned',assigned,'subject',subject,'state',state,'product',product,'updated',updated_at,'version',version,
    'orderStage',order_stage,'orderNo',order_no,'eta',eta,'tracking',tracking,'due',due,'expiry',expiry,'tags',tags) order by case when p->>'queue'='delivery' then eta end asc nulls last,due asc nulls last,expiry asc nulls last,updated_at desc,ref desc)
   from page),'[]'::jsonb)) into result;
 return result;
end $$;

create or replace function public.sales_action_internal(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); staff boolean:=coalesce((p->>'staff')::boolean,false);
 previous_order jsonb; stage text;
 r public.sales_cases; act text:=p->>'action'; msg text:=trim(coalesce(p->>'text',''));
 payload jsonb:='{}'; eid bigint; price numeric; internal boolean:=false;
 today date:=(now() at time zone 'Asia/Hong_Kong')::date;
begin
 if length(p::text)>12000 or length(msg)>4000 then raise exception 'Message too long'; end if;
 select * into r from public.sales_cases where id=(p->>'id')::uuid for update;
 if not found or (staff and (uid is not distinct from r.buyer or not exists(select from public.sales_staff where user_id=uid and public.user_is_catalogue_editor(uid))))
   or (not staff and not ((uid is not null and uid is not distinct from r.buyer)
     or (r.guest and r.request_key is not distinct from (p->>'key')::uuid)))
 then raise exception 'Access denied';end if;
 if (p->>'version')::integer is distinct from r.version then raise exception 'Case changed. Refresh before continuing.'; end if;
 if r.state='closed' then raise exception 'Case closed';end if;
 if act in ('reply','note','message','revise') then
   if msg='' then raise exception 'Enter a message';end if;
   payload:=jsonb_build_object('text',msg);
 end if;
 if staff then
   internal:=act not in ('reply','sent','close');
   if act not in ('assign','approve','note') and r.assigned is distinct from uid then raise exception 'Assign this case first';end if;
   select kind,sales_events.payload into stage,previous_order from public.sales_events where case_id=r.id
     and kind in ('ordered','production','partial','shipped','fulfilled') order by id desc limit 1;
   case
   when act in ('ordered','production','shipped','fulfilled') then
     if r.state<>'accepted' or act is distinct from
       (case coalesce(stage,'') when '' then 'ordered' when 'ordered' then 'production'
        when 'partial' then 'shipped' when 'production' then 'shipped' when 'shipped' then 'fulfilled' end)
       then raise exception 'Invalid order transition'; end if;
     internal:=false;
     if length(coalesce(p->>'tracking',''))>100 or
        (nullif(p->>'eta','') is not null and
        ((p->>'eta') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (p->>'eta')::date<today)) then
       raise exception 'Check estimated delivery or tracking'; end if;
     payload:=jsonb_build_object('eta',coalesce(nullif(p->>'eta',''),previous_order->>'eta'),
       'tracking',case when act='shipped' then nullif(trim(p->>'tracking'),'') else previous_order->>'tracking' end,
       'text','SO-'||r.ref||'-'||r.revision,'number',r.revision,
       'currency',r.draft->>'currency','total',r.draft->'total');
     if act='shipped' then
       declare batch jsonb:='[]'; line jsonb; prior int; amount int; remaining int:=0; n int:=0; qty int; dispatched int:=0;
       begin
         for line in select value from jsonb_array_elements(coalesce(r.draft->'lines',jsonb_build_array(r.draft))) loop
           qty:=(line->>'quantity')::integer;
           prior:=coalesce((previous_order->'batch'->n->>'sent')::int,0);
           amount:=coalesce((p->'quantities'->>n)::int,qty-prior);
           if qty is null or amount<0 or prior+amount>qty then raise exception 'Invalid shipment quantity'; end if;
           dispatched:=dispatched+amount;
           remaining:=remaining+qty-prior-amount;
           batch:=batch||jsonb_build_array(jsonb_build_object('code',coalesce(line->>'code',r.product,'—'),'quantity',amount,'sent',prior+amount,'remaining',qty-prior-amount));
           n:=n+1;
         end loop;
         if dispatched=0 or (p ? 'quantities' and (jsonb_array_length(p->'quantities')<>n or exists(select from jsonb_array_elements_text(p->'quantities') v where v is null or v !~ '^[0-9]+$'))) then raise exception 'Check shipment'; end if;
         if remaining>0 then act:='partial'; end if;
         payload:=payload||jsonb_build_object('batch',batch);
       end;
     end if;
   when act='close' and stage is not null and stage<>'fulfilled' then
     raise exception 'Order in progress';
   when act='assign' then
     select user_id,jsonb_build_object('text',label) into r.assigned,payload from public.sales_staff where user_id=(p->>'owner')::uuid and public.user_is_catalogue_editor(user_id);
     if not found then raise exception 'Invalid owner';end if;
     if r.state='new' then r.state:='open';end if;
   when act in ('reply','note') then null;
   when act='close' and r.state in ('open','accepted','declined','revision','draft') then r.state:='closed';
   when act='draft' and r.state in ('open','draft','approved','revision','sent') and r.subject='quote' then
     price:=(p->>'price')::numeric;
     if price is null or price<=0 or price>1000000000 or round(price,4)<>price
       or coalesce(p->>'currency','') not in ('USD','HKD','EUR','CNY')
       or coalesce((p->>'days')::int,0) not between 1 and 3650
       or coalesce((p->>'until')::date,today-1)<today or msg=''
       or (r.state='sent' and (r.draft->>'until')::date>=today)
     then raise exception 'Check price, expiry, lead time and terms';end if;
     r.state:='draft';
     r.draft:=jsonb_build_object('price',price,'currency',p->>'currency','days',(p->>'days')::int,'until',(p->>'until')::date,
       'quantity',r.quantity,'total',round(price*r.quantity,2),'terms',msg,'number',r.revision+1);
     if r.requested_items is not null then
       declare lines jsonb:=(p->>'lines')::jsonb; result jsonb:='[]'; v jsonb; line jsonb;
         amount numeric; subtotal numeric:=0; minimum integer; count_pcs integer; n integer:=0; units bigint:=0;
       begin
         if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines)<>jsonb_array_length(r.requested_items)
           then raise exception 'Missing lines';end if;
         for v in select value from jsonb_array_elements(r.requested_items) loop
           line:=lines->n; n:=n+1;
           minimum:=(line->>'moq')::integer; price:=(line->>'price')::numeric;
           if line->>'code' is distinct from v->>'code' or not coalesce(minimum between 1 and 100000000,false)
             or not coalesce(price>0 and price<=1000000000 and price=round(price,4),false)
             then raise exception 'Invalid line'; end if;
           count_pcs:=greatest(minimum,(v->>'quantity')::integer);
           amount:=round(count_pcs*price,2);
           if amount<=0 then raise exception 'Line rounds to zero'; end if;
           result:=result||jsonb_build_object('code',v->>'code','requested',v->'quantity','moq',minimum,
             'quantity',count_pcs,'price',price,'amount',amount);
           units:=units+count_pcs; subtotal:=subtotal+amount;
         end loop;
         r.draft:=(r.draft-'price')||jsonb_build_object('lines',result,'quantity',units,'total',subtotal);
       end;
     end if;
     payload:=r.draft;
   when act='approve' and r.state='draft' and (r.draft->>'until')::date>=today and exists(select from public.sales_staff where user_id=uid and can_approve)
     then r.state:='approved';
   when act='sent' and r.state='approved' and (r.draft->>'until')::date>=today then
     r.state:='sent'; r.revision:=r.revision+1;payload:=r.draft;
   else raise exception 'Action unavailable';end case;
 else
   case
   when act='message' then null;
   when act='accept' and r.state='sent' and (r.draft->>'until')::date>=today then r.state:='accepted';
   when act='decline' and r.state='sent' then r.state:='declined';
   when act='revise' and r.state='sent' then r.state:='revision';
   else raise exception 'Action unavailable';end case;
 end if;
 update public.sales_cases set version=version+1,updated_at=now(),assigned=r.assigned,state=r.state,draft=r.draft,revision=r.revision where id=r.id;
 insert into public.sales_events(case_id,actor,kind,internal,payload) values(r.id,uid,act,internal,payload) returning id into eid;
 if not internal and (not staff or r.buyer is not null) then
   insert into public.sales_notifications(event_id,audience) values(eid,case when staff then 'member' else 'sales' end);
 end if;
end $$;
create or replace function public.production_coverage()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(s.model_key,coalesce((
   select sum(jsonb_array_length(g->'indices')) from jsonb_array_elements(s.groups) g
   where g ? 'partType' or g ? 'customType'
 ),0)), '{}') from public.artwork_structures s where public.artwork_access()
$$;
revoke all on function public.production_coverage() from public,anon;
grant execute on function public.production_coverage() to authenticated;
notify pgrst,'reload schema';
