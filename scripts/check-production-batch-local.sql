-- Run with psql against a local test database with a seeded artwork operator.
-- Test models are never published. All mutations are rolled back.
begin;
do $$
declare
  who uuid;
  a text:=substr(replace(gen_random_uuid()::text,'-',''),1,16);
  b text:=substr(replace(gen_random_uuid()::text,'-',''),1,16);
  original jsonb:='[{"name":"Frame","partType":"metal","indices":[0,1]},{"name":"Stone","customType":"Crystal","indices":[2]}]';
  replacement jsonb:=jsonb_set(original,'{0,policy}','{"mode":"linked","link":"Metal","colour":true,"finish":true,"hide":false,"logo":true,"text":true,"finishes":["04"]}');
  job jsonb;
  batch uuid;
  k text;
begin
  select user_id into strict who from public.artwork_operators limit 1;
  perform set_config('request.jwt.claim.sub',who::text,true);
  foreach k in array array[a,b] loop
    perform public.save_artwork_structure(k,3,0,original);
  end loop;
  job:=jsonb_build_array(jsonb_build_object('key',a,'revision',1,'layout',replacement),
                         jsonb_build_object('key',b,'revision',1,'layout',replacement));
  batch:=public.production_batch(job);
  if (select count(*) from public.artwork_structures where model_key in (a,b) and groups=replacement)<>2 then
    raise exception 'Wrong type or missing group';
  end if;
  perform public.production_batch(null,batch);
  if (select count(*) from public.artwork_structures where model_key in (a,b) and revision=3 and groups=original)<>2 then
    raise exception 'Incomplete restore';
  end if;
  batch:=public.production_batch(jsonb_set(jsonb_set(job,'{0,revision}','3'),'{1,revision}','3'));
  -- Change the last locked item. A stale restore must not touch the first.
  perform public.save_artwork_structure(greatest(a,b),3,4,original);
  begin
    perform public.production_batch(null,batch);
    raise exception 'Stale undo accepted';
  exception when raise_exception then
    if sqlerrm<>'Structure changed' then raise;end if;
  end;
  if not exists(select from public.artwork_structures where model_key=least(a,b) and revision=4 and groups=replacement)
    then raise exception 'Partial undo';end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  begin
    perform public.production_batch(null,batch);
    raise exception 'Unauthorized undo';
  exception when raise_exception then
    if sqlerrm<>'Operator required' then raise;end if;
  end;
end$$;
rollback;
