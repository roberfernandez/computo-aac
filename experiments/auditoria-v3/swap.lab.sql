-- Local fixture only, after the approved-account migration and legacy guard.
-- Keep the existing owner check, empty search path and compare-before-swap.
alter function public.computo_calendar_swap(integer,jsonb,jsonb,text) security definer;
alter function public.computo_calendar_swap(integer,jsonb,jsonb,text) owner to calendar_writer;
-- Return both exact database timestamps inside the same locked transaction.
alter function public.computo_calendar_swap(integer,jsonb,jsonb,text) rename to lab_swap_locked;
revoke all on function public.lab_swap_locked(integer,jsonb,jsonb,text) from public,anon,authenticated;
create function public.computo_calendar_swap(p_year integer,p_expected jsonb,p_next jsonb,p_restore text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target jsonb; revisions jsonb;
begin
  target := public.lab_swap_locked(p_year,p_expected,p_next,p_restore);
  select jsonb_build_object('plan',a.updated_at,'periods',b.updated_at) into strict revisions
    from public.computo_sync a join public.computo_sync b using(user_id)
    where a.user_id=auth.uid() and a.storage_key='metro-year-'||p_year and b.storage_key='metro-periods-'||p_year;
  return target || jsonb_build_object('revisions',revisions);
end;
$$;
alter function public.computo_calendar_swap(integer,jsonb,jsonb,text) owner to calendar_writer;
revoke all on function public.computo_calendar_swap(integer,jsonb,jsonb,text) from public,anon;
grant execute on function public.computo_calendar_swap(integer,jsonb,jsonb,text) to authenticated;
