-- Direct preview URLs must obey the same policy as the model.
create function public.check_catalogue_card(card text) returns void language plpgsql stable security definer set search_path='' as $$
begin
 if not public.user_is_catalogue_editor(auth.uid()) and not exists(
   select from public.catalogue_models where descriptor->>'id'=card and public.link_visible(model_key)
 ) then raise insufficient_privilege; end if;
end $$;
grant execute on function public.check_catalogue_card(text) to anon,authenticated;
create policy library_product_scope on public.user_library_items as restrictive for all to authenticated
 using(exists(select from public.products p where p.id=product_id))
 with check(exists(select from public.products p where p.id=product_id));
-- Existing inbox functions run with owner privileges. Check the current
-- membership on each access, including after revocation.
alter function public.sales_inbox(jsonb) rename to sales_inbox_internal;
revoke execute on function public.sales_inbox_internal(jsonb) from public,anon,authenticated;
create function public.sales_inbox(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 result:=public.sales_inbox_internal(p);
 if coalesce((p->>'staff')::boolean,false) then return result;end if;
 return jsonb_set(result,'{items}',coalesce((select jsonb_agg(entry order by n)
   from jsonb_array_elements(result->'items') with ordinality as e(entry,n)
   join public.sales_cases c on c.id=(entry->>'id')::uuid
   where public.design_model_access(c.snapshot->'recipe'->>'artwork_key')),'[]'::jsonb));
end $$;
grant execute on function public.sales_inbox(jsonb) to anon,authenticated;
create function public.guard_case_design() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not public.design_model_access(new.snapshot->'recipe'->>'artwork_key') then raise insufficient_privilege;end if;
 return new;
end $$;
create trigger guard_sales_design before insert on public.sales_cases for each row execute function public.guard_case_design();
notify pgrst,'reload schema';
