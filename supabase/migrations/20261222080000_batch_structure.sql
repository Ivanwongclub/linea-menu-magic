-- Batch operations are insert-only. Never overwrite a colleague's revision
-- or silently sync a reviewed private model after a concurrent publication.
create function public.apply_structure_template(k text,parts integer,expected integer,layout jsonb,
 template_id uuid,category_name text,private_model boolean)
returns integer language plpgsql security definer set search_path='' as $$
declare r public.artwork_releases%rowtype;
begin
 if not coalesce(public.artwork_access(),false) then raise exception 'Operator required'; end if;
 if expected is distinct from 0 or layout is null then raise exception 'Structure changed';end if;
 perform 1 from public.structure_templates t where t.id=template_id and t.parts=$2 and t.category=category_name for share;
 if not found then raise exception 'Template changed'; end if;
 select * into r from public.artwork_releases where model_key=k for share;
 if (r.model_key is not null and r.category is distinct from category_name)
   or private_model is distinct from (r.model_key is not null and r.stage<>'live')
 then raise exception 'Release changed';end if;
 return public.save_artwork_structure(k,parts,expected,layout);
end $$;
revoke all on function public.apply_structure_template(text,integer,integer,jsonb,uuid,text,boolean) from public,anon;
grant execute on function public.apply_structure_template(text,integer,integer,jsonb,uuid,text,boolean) to authenticated;
notify pgrst,'reload schema';
