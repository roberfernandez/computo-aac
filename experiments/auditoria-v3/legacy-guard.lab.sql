-- Disposable lab only. Assumes the fixture in postgres.cjs, including mock auth.
create role calendar_writer nologin noinherit;
grant usage on schema auth,public to calendar_writer,authenticated;
grant select on public.solicitudes_acceso to calendar_writer;
grant select,insert,update on public.computo_sync to calendar_writer;
grant select,insert,update,delete on public.computo_sync to authenticated;

-- Model the existing owner check separately from the additional restriction.
alter table public.computo_sync enable row level security;
create policy lab_owner on public.computo_sync to authenticated,calendar_writer
  using (user_id=auth.uid()) with check (user_id=auth.uid());

-- No direct insert/update/delete or renaming into or out of protected keys.
create policy lab_no_insert on public.computo_sync as restrictive for insert to authenticated
  with check (storage_key !~ '^(metro-(year|periods)-|private-sync-history-|private-sap-restore-)');
create policy lab_no_update on public.computo_sync as restrictive for update to authenticated
  using (storage_key !~ '^(metro-(year|periods)-|private-sync-history-|private-sap-restore-)')
  with check (storage_key !~ '^(metro-(year|periods)-|private-sync-history-|private-sap-restore-)');
create policy lab_no_delete on public.computo_sync as restrictive for delete to authenticated
  using (storage_key !~ '^(metro-(year|periods)-|private-sync-history-|private-sap-restore-)');

-- Only the isolated, non-login function owner may write the pair.
alter function public.computo_calendar_commit(integer,jsonb,jsonb,jsonb) security definer;
alter function public.computo_calendar_commit(integer,jsonb,jsonb,jsonb) owner to calendar_writer;
