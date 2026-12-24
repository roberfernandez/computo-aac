create or replace function public.computo_calendar_swap(
  p_year integer, p_expected jsonb, p_next jsonb, p_restore text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  ykey text := 'metro-year-' || p_year;
  pkey text := 'metro-periods-' || p_year;
  prefix text := 'private-sap-restore-v1-' || p_year || '-';
  snapshot jsonb;
  target jsonb := p_next;
  n integer;
begin
  if owner_id is null or not exists (select 1 from public.solicitudes_acceso s where s.user_id=owner_id and s.estado='aprobado') then
    raise insufficient_privilege;
  end if;
  if p_year is null or p_year not between 2000 and 2100 or (p_next is null)=(p_restore is null) then
    raise exception 'invalid request';
  end if;
  insert into public.computo_sync(user_id,storage_key,payload,updated_at)
    values(owner_id,ykey,'{}',now()),(owner_id,pkey,'[]',now())
    on conflict(user_id,storage_key) do nothing;
  perform 1 from public.computo_sync where user_id=owner_id and storage_key in (ykey,pkey)
    order by storage_key for update;
  select jsonb_build_object('plan',case when a.payload->>'__deleted'='true' then '{}'::jsonb else a.payload end,
    'periods',case when b.payload->>'__deleted'='true' then '[]'::jsonb else b.payload end)
    into strict snapshot from public.computo_sync a join public.computo_sync b using(user_id)
    where a.user_id=owner_id and a.storage_key=ykey and b.storage_key=pkey;
  if snapshot is distinct from p_expected then raise exception 'calendar changed'; end if;
  if p_restore is not null then
    if not starts_with(p_restore,prefix) then raise exception 'wrong year'; end if;
    select payload into strict target from public.computo_sync where user_id=owner_id and storage_key=p_restore;
  end if;
  if jsonb_typeof(target->'plan') is distinct from 'object' or jsonb_typeof(target->'periods') is distinct from 'array'
    or (p_restore is null and exists (select from generate_series(1,12) m where
      jsonb_array_length(target->'plan'->m::text->'days') is distinct from
        extract(day from make_date(p_year,m,1)+interval '1 month - 1 day')::integer))
    then raise exception 'invalid calendar'; end if;
  insert into public.computo_sync(user_id,storage_key,payload,updated_at)
    values(owner_id,prefix || gen_random_uuid(),snapshot,clock_timestamp());
  update public.computo_sync set payload=case when storage_key=ykey then target->'plan' else target->'periods' end,
    updated_at=clock_timestamp() where user_id=owner_id and storage_key in (ykey,pkey);
  get diagnostics n = row_count;
  if n<>2 then raise exception 'incomplete write'; end if;
  return target;
end;
$$;
revoke all on function public.computo_calendar_swap(integer,jsonb,jsonb,text) from public,anon;
grant execute on function public.computo_calendar_swap(integer,jsonb,jsonb,text) to authenticated;

