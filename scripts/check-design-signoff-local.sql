-- Local test fixture only. Supply buyer, staff and artwork as psql variables.
-- This transaction always rolls back, including notifications.
\set ON_ERROR_STOP on
begin;
select set_config('qa.design',gen_random_uuid()::text,true);
select set_config('qa.staff',:'staff',true);
select set_config('qa.buyer',:'buyer',true);
select set_config('request.jwt.claim.sub',current_setting('qa.buyer'),true);
insert into public.designs(id,name,owner_id,draft_recipe)
values(current_setting('qa.design')::uuid,'Test design',current_setting('qa.buyer')::uuid,
 jsonb_build_object('recipe_version',3,'size_variant_id','24','finish_id','WINC-ROSE-GOLD',
 'artwork_key',:'artwork','layers','[]'::jsonb,'zones','[]'::jsonb,'hidden_groups','[]'::jsonb));
select public.sales_submit(jsonb_build_object('subject','quote','key',gen_random_uuid(),
 'design',current_setting('qa.design'),'name','Local fixture','email','qa@example.invalid',
 'message','Sign-off test','quantity',100));
do $$
declare c sales_cases; a text; p jsonb; frozen jsonb;
begin
 select * into strict c from sales_cases where design_id=current_setting('qa.design')::uuid;
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 foreach a in array array['assign','draft','approve','sent'] loop
  perform sales_action(jsonb_build_object('id',c.id,'version',c.version,'action',a,'owner',current_setting('qa.staff'),'staff',true,'price',1.25,'currency','HKD','days',14,'until',current_date+14,'text','Local QA'));
  select * into c from sales_cases where design_id=current_setting('qa.design')::uuid;
 end loop;
 perform set_config('request.jwt.claim.sub',current_setting('qa.buyer'),true);
 p:=jsonb_build_object('id',c.id,'version',c.version,'action','accept');
 begin perform sales_action(p);raise exception 'Missing confirmation accepted';
 exception when raise_exception then if sqlerrm<>'Design confirmation required' then raise;end if;end;
 p:=p||jsonb_build_object('confirmedDesign',c.snapshot->>'proofVersion');
 begin perform sales_action(p||'{"confirmedQuote":"999"}');raise exception 'Wrong quote accepted';
 exception when raise_exception then if sqlerrm<>'Design confirmation required' then raise;end if;end;
 perform sales_action(p||'{"confirmedQuote":"1"}');
 select * into c from sales_cases where design_id=current_setting('qa.design')::uuid;
 frozen:=c.snapshot;
 if not (frozen?'signoff') then raise exception 'Missing signoff';end if;
 begin update sales_cases set snapshot=snapshot-'proofVersion' where id=c.id;raise exception 'Locked snapshot changed';
 exception when raise_exception then if sqlerrm<>'Confirmed design is locked' then raise;end if;end;
 update designs set draft_recipe=jsonb_set(draft_recipe,'{size_variant_id}','"30"') where id=c.design_id;
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 perform sales_action(jsonb_build_object('id',c.id,'version',c.version,'action','ordered','staff',true));
 if not exists(select from sales_events where kind='ordered' and case_id=c.id and payload->>'designVersion'=frozen->>'proofVersion')
 or not exists(select from sales_cases where id=c.id and snapshot=frozen) then raise exception 'Order binding failed';end if;
end$$;
rollback;
