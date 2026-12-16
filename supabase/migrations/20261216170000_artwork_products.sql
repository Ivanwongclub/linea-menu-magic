-- A private association survives catalogue re-imports without exposing supplier
-- data or original object paths through the public product row.
create table public.artwork_reviews (
  sha text primary key check (sha ~ '^[a-f0-9]{64}$'),
  category text not null check (length(btrim(category)) between 1 and 120),
  subtype text not null check (length(btrim(subtype)) between 1 and 120),
  finish text not null check (length(finish) between 1 and 80),
  product_id uuid unique references public.products(id) on delete set null,
  revision int not null default 1,
  updated_by uuid not null default auth.uid()
);
alter table public.artwork_reviews enable row level security;
revoke all on public.artwork_reviews from public,anon,authenticated;
grant select on public.artwork_reviews to authenticated;
create policy "Operators see reviews" on public.artwork_reviews for select
  to authenticated using (public.artwork_access());

create function public.save_artwork_review(
  p_sha text, p_category text, p_subtype text, p_finish text, p_revision int,
  p_name text, p_code text, p_category_id uuid
) returns public.artwork_reviews language plpgsql security definer set search_path = '' as $$
declare
  saved public.artwork_reviews;
  created uuid;
begin
  if public.artwork_access() is not true then
    raise insufficient_privilege;
  end if;
  if not exists (
    select from jsonb_array_elements((select cards from public.artwork_catalogues
      order by created_at desc limit 1)) card where card->>'sha'=p_sha
  ) then raise exception 'Reload catalogue'; end if;
  if p_revision=0 then
    insert into public.artwork_reviews(sha,category,subtype,finish)
    values(p_sha,btrim(p_category),btrim(p_subtype),p_finish) returning * into saved;
  else
    update public.artwork_reviews set category=btrim(p_category),subtype=btrim(p_subtype),
      finish=p_finish,revision=revision+1,updated_by=auth.uid()
    where sha=p_sha and revision=p_revision returning * into saved;
    if not found then raise exception 'Reload catalogue'; end if;
  end if;
  if p_name is not null then
    if saved.product_id is not null or coalesce(length(btrim(p_code)),0) not between 1 and 120
      or length(btrim(p_name)) not between 1 and 160
      or not exists(select from public.product_categories where id=p_category_id and is_active)
      or not exists(select from storage.objects where bucket_id='artwork-originals' and name='sha256/'||p_sha)
      or not exists(select from public.artwork_intakes where files->0->>'sha'=p_sha)
      or exists(select from public.artwork_intakes where files->0->>'sha'=p_sha and product_id is not null)
    then raise exception 'Check model and product details'; end if;
    perform pg_advisory_xact_lock(hashtextextended(lower(btrim(p_code)),0));
    if exists(select from public.products where lower(btrim(item_code))=lower(btrim(p_code)))
    then raise unique_violation; end if;
    insert into public.products(name,item_code,slug,status,is_public)
      values(btrim(p_name),btrim(p_code),'art-'||gen_random_uuid()::text,'draft',false)
      returning id into created;
    insert into public.product_category_map(product_id,category_id,is_primary)
      values(created,p_category_id,true);
    update public.artwork_reviews set product_id=created where sha=p_sha returning * into saved;
  end if;
  return saved;
end $$;
revoke all on function public.save_artwork_review(text,text,text,text,int,text,text,uuid) from public,anon;
grant execute on function public.save_artwork_review(text,text,text,text,int,text,text,uuid) to authenticated;
