-- Preserve the last committed layout atomically when it is superseded.
create table public.structure_history (
 model_key text not null references public.artwork_structures(model_key) on delete cascade,
 revision integer not null,
 part_count integer not null,
 groups jsonb,
 changed_at timestamptz not null,
 primary key(model_key,revision)
);
alter table public.structure_history enable row level security;
revoke all on public.structure_history from public,anon,authenticated;
grant select on public.structure_history to authenticated;
create policy "Operator history" on public.structure_history for select to authenticated
 using ((select public.artwork_access()));

create function public.archive_structure_revision() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.structure_history(model_key,revision,part_count,groups,changed_at)
 values(old.model_key,old.revision,old.part_count,old.groups,old.changed_at);
 return new;
end $$;
revoke all on function public.archive_structure_revision() from public,anon,authenticated;
create trigger archive_structure before update of revision on public.artwork_structures
 for each row when (old.revision <> new.revision) execute function public.archive_structure_revision();
notify pgrst,'reload schema';
