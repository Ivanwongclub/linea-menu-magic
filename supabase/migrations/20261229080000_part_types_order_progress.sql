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
      or jsonb_array_length(g->'indices')=0 or (g ? 'partType' and coalesce(g->>'partType','') not in ('gem','metal','trim')) or (g-'name'-'indices'-'partType')<>'{}'::jsonb)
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

create or replace function public.sales_action_internal(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); staff boolean:=coalesce((p->>'staff')::boolean,false);
 stage text;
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
   select kind into stage from public.sales_events where case_id=r.id
     and kind in ('ordered','production','shipped','fulfilled') order by id desc limit 1;
   case
   when act in ('ordered','production','shipped','fulfilled') then
     if r.state<>'accepted' or act is distinct from
       (case coalesce(stage,'') when '' then 'ordered' when 'ordered' then 'production'
        when 'production' then 'shipped' when 'shipped' then 'fulfilled' end)
       then raise exception 'Invalid order transition'; end if;
     internal:=false;
     payload:=jsonb_build_object('text','SO-'||r.ref||'-'||r.revision,'number',r.revision,
       'currency',r.draft->>'currency','total',r.draft->'total');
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
