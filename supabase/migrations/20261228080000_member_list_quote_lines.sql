create table public.saved_products (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity integer not null check (quantity between 1 and 100000000),
  primary key(owner_id,product_id)
);
alter table public.saved_products enable row level security;
revoke all on public.saved_products from public,anon,authenticated;
grant select,insert,update,delete on public.saved_products to authenticated;
create policy own_list on public.saved_products for all to authenticated
using (owner_id=auth.uid()) with check (owner_id=auth.uid() and exists (
 select 1 from public.products p where p.id=product_id and p.is_public and p.status='active' and public.catalogue_access(p.brand_id)
));
alter table public.sales_cases add column requested_items jsonb;
create or replace function public.sales_submit(p jsonb) returns text language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid(); k uuid:=(p->>'key')::uuid;
  email text:=lower(trim(p->>'email')); topic text:=p->>'subject';
  did uuid:=nullif(p->>'design','')::uuid; qty integer:=nullif(p->>'quantity','')::int;
  items jsonb; snap jsonb; r public.sales_cases; eid bigint;
begin
  if k is null or coalesce(p->>'website','')<>'' or length(p::text)>16000
    or coalesce(length(trim(p->>'name')),0) not between 1 and 120
    or coalesce(length(trim(p->>'message')),0) not between 1 and 5000
    or coalesce(topic,'') not in ('quote','sample','other','partnership','custom')
    or coalesce(email,'') !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(email)>254
    or length(p->>'product')>200 or length(p->>'company')>180 or length(p->>'phone')>60
    or (topic='quote' and qty is null) or (did is not null and topic<>'quote')
  then raise exception 'Invalid request'; end if;
  perform pg_advisory_xact_lock(hashtextextended(email,1));
  select * into r from public.sales_cases where request_key=k;
  if found then
    if r.guest <> (uid is null) or r.buyer is distinct from uid or r.contact->>'email'<>email then raise exception 'Invalid request'; end if;
    return 'WC-'||r.ref;
  end if;
  if (select count(*) from public.sales_cases where contact->>'email'=email and created_at>now()-interval '10 minutes')>=8
    then raise exception 'Too many requests'; end if;
  if did is not null then
    select jsonb_build_object('name',name,'product_id',product_id,'updated',draft_updated_at,'recipe',draft_recipe)
      into snap from public.designs where id=did and owner_id=uid and draft_recipe is not null;
    if snap is null then raise exception 'Select your own saved design';end if;
  end if;
  if p ? 'items' then
    if topic<>'quote' or did is not null or jsonb_typeof(p->'items') is distinct from 'array'
       or jsonb_array_length(p->'items') not between 1 and 50 then raise exception 'Invalid list'; end if;
    select jsonb_agg(jsonb_build_object('id',pr.id,'code',pr.item_code,'quantity',i.quantity,
        'moq',greatest(1,coalesce(pr.moq_qty,1)),'brand',pr.brand_id) order by i.pos)
      into items from jsonb_array_elements(p->'items') with ordinality a(entry,pos)
      cross join lateral (select (entry->>'quantity')::integer quantity, a.pos) i
      join public.products pr on pr.id=(entry->>'id')::uuid
      where pr.status='active' and pr.is_public and public.catalogue_access(pr.brand_id)
        and i.quantity between 1 and 100000000 and pr.item_code is not null;
    if items is null or jsonb_array_length(items)<>jsonb_array_length(p->'items')
       or (select count(distinct x->>'id') from jsonb_array_elements(items)x)<>jsonb_array_length(items)
       or (select sum((x->>'quantity')::integer) from jsonb_array_elements(items)x)<>qty
       or (select string_agg(x->>'code',', ' order by n) from jsonb_array_elements(items) with ordinality t(x,n)) is distinct from p->>'product'
       then raise exception 'Check products and quantities'; end if;
  end if;
  insert into public.sales_cases(request_key,buyer,guest,contact,subject,product,design_id,snapshot,quantity,message,requested_items)
    values(k,uid,uid is null,jsonb_build_object('name',trim(p->>'name'),'email',email,'company',p->>'company','phone',p->>'phone'),
      topic,nullif(trim(p->>'product'),''),did,snap,qty,trim(p->>'message'),items) returning * into r;
  insert into public.sales_events(case_id,actor,kind,internal,payload) values(r.id,uid,'submitted',false,'{}') returning id into eid;
  insert into public.sales_notifications(event_id,audience) values(eid,'sales');
  return 'WC-'||r.ref;
end $$;

create or replace function public.case_visible(c public.sales_cases) returns boolean
language sql stable set search_path='' as $$
 select not exists (
   select 1 from jsonb_array_elements(c.requested_items) x
   left join public.products p on p.id=(x->>'id')::uuid
   where (p.id is null and x->>'brand' is not null) or
     not coalesce(public.catalogue_access((x->>'brand')::uuid),false) or
     not coalesce(public.catalogue_access(p.brand_id),false)
 ) and (c.snapshot is null or public.history_scope(c.submission_brand,(c.snapshot->>'product_id')::uuid,c.snapshot->'recipe'->>'artwork_key'))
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
      'items',(select jsonb_agg(x-'brand'-'id' order by n) from jsonb_array_elements(r.requested_items) with ordinality a(x,n)),'message',r.message,'snapshot',r.snapshot,'draft',case when staff then r.draft end,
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
create or replace function public.sales_action_internal(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); staff boolean:=coalesce((p->>'staff')::boolean,false);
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
   case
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
