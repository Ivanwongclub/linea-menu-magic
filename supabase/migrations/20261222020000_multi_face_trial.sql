-- Only public trial metrics. A released rule (even one predating trials)
-- supersedes the worker result. Do not disclose job reports or intake IDs.
create or replace function public.editor_trials() returns jsonb
language sql stable security definer set search_path='' as $$
  with trials as (
    select r.model_key, j.report->'trial' as result, 0 as revision, 24::numeric as extent
    from public.artwork_releases r left join public.artwork_jobs j using(fingerprint)
    where r.stage='live' and not exists (
      select 1 from public.artwork_processing p where p.stage='live' and p.model_key=r.model_key)
    union all
    select p.model_key,p.rules->'trial',p.revision,(p.rules->>'sizeMm')::numeric
    from public.artwork_processing p where p.stage='live' and not exists (
      select 1 from public.artwork_releases r where r.model_key=p.model_key and r.stage<>'live')
  )
  select coalesce(jsonb_object_agg(model_key,jsonb_build_object(
    'revision',revision,'extent',extent,'engine',result->'engine','size',result->'size',
    'face',result->'face','logo',result->'logo','combined',result->'combined',
    'multiFaces',result->'multiFaces','pairSize',result->'pairSize')), '{}'::jsonb)
  from trials
$$;
revoke all on function public.editor_trials() from public;
grant execute on function public.editor_trials() to anon,authenticated;
notify pgrst,'reload schema';
