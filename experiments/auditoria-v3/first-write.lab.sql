-- CANDIDATA · NO APLICADA · no modifica datos existentes.
-- Generaliza public.computo_calendar_swap (20261224190104): compara los sellos updated_at de las dos filas del año
-- y las escribe a la vez. Los clientes antiguos siguen usando el upsert REST de siempre.
create or replace function public.computo_calendar_commit(
  p_year integer, p_expected jsonb, p_plan jsonb, p_periods jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  deleting boolean := p_plan is null and p_periods is null;
  created_keys text[];
  owner_id uuid := auth.uid();
  ykey text := 'metro-year-' || p_year;
  pkey text := 'metro-periods-' || p_year;
  cur_plan timestamptz; cur_periods timestamptz; stamp timestamptz := clock_timestamp();
begin
  if owner_id is null or not exists (select 1 from public.solicitudes_acceso s where s.user_id=owner_id and s.estado='aprobado') then
    raise insufficient_privilege;
  end if;
  if deleting then p_plan := '{}'; p_periods := '[]'; end if;
  if p_year is null or p_year not between 2000 and 2100 or jsonb_typeof(p_plan) is distinct from 'object'
     or jsonb_typeof(p_periods) is distinct from 'array' then raise exception 'invalid request'; end if;
  -- Reject inconsistent references even when a caller skips the client checks.
  if exists (
    select 1 from jsonb_array_elements(p_periods) p
    where jsonb_typeof(p->'id') is distinct from 'string' or p->>'id'=''
       or coalesce(p->>'kind','') not in ('RJ','MINI','VACACIONES','PATERNIDAD','VAC_ANTERIOR')
       or coalesce(p->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(p->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or (p->>'start')::date > (p->>'end')::date
  ) or jsonb_array_length(p_periods) <> (select count(distinct p->>'id') from jsonb_array_elements(p_periods) p)
  then raise exception 'invalid periods' using errcode='22023'; end if;

  if exists (
    select 1 from jsonb_each(p_plan) m
    where m.key !~ '^([1-9]|1[0-2])$' or jsonb_typeof(m.value->'days') is distinct from 'array'
  ) then raise exception 'invalid month' using errcode='22023'; end if;

  if exists (
    with days as (
      select m.key, d, make_date(p_year,m.key::int,(d->>'day')::int) as dt
      from jsonb_each(p_plan) m cross join lateral jsonb_array_elements(m.value->'days') d
    ), periods as (select value as p from jsonb_array_elements(p_periods))
    select 1 from days full join periods on d->>'periodId'=p->>'id'
    where d is null or dt is null or jsonb_typeof(d->'day') is distinct from 'number'
       or (d ? 'periodId' and (
         jsonb_typeof(d->'periodId') is distinct from 'string' or p is null
         or dt not between (p->>'start')::date and (p->>'end')::date
         or not coalesce(case
           when p->>'periodYear'='ANTERIOR' and p->>'kind' in ('MINI','VACACIONES')
             then d->>'status'='VAC_ANTERIOR' and d->>'priorOrigin'=p->>'kind'
           when p->>'kind'='MINI' then d->>'status' in ('LAUDO','MINI')
           when p->>'kind'='VAC_ANTERIOR' and p->>'priorOrigin'='COMPUTO'
                and d->>'status'='COMPUTO_POSITIVO_ANTERIOR' then true
           when p->>'kind'='VAC_ANTERIOR' and p ? 'priorOrigin'
             then d->>'status'='VAC_ANTERIOR' and d->>'priorOrigin'=p->>'priorOrigin'
           else d->>'status'=p->>'kind' end,false)))
    union all select 1 from days group by dt having count(*)>1
    union all select 1 from days where d->>'status'='LAUDO' and d ? 'periodId'
      group by d->>'periodId' having count(*)>1
  ) then raise exception 'invalid links' using errcode='22023'; end if;
  -- crea filas vacías si faltan (igual que la RPC actual) y bloquea ambas en orden fijo
  with added as (insert into public.computo_sync(user_id,storage_key,payload,updated_at)
    values(owner_id,ykey,'{}',now()),(owner_id,pkey,'[]',now()) on conflict(user_id,storage_key) do nothing returning storage_key)
  select coalesce(array_agg(storage_key), array[]::text[]) into created_keys from added;
  perform 1 from public.computo_sync where user_id=owner_id and storage_key in (ykey,pkey) order by storage_key for update;
  select updated_at into cur_plan from public.computo_sync where user_id=owner_id and storage_key=ykey;
  select updated_at into cur_periods from public.computo_sync where user_id=owner_id and storage_key=pkey;
  -- Only placeholders created by this call represent absence.
  if ykey = any(created_keys) then cur_plan := null; end if;
  if pkey = any(created_keys) then cur_periods := null; end if;
  if jsonb_typeof(p_expected) is distinct from 'object'
    or not (p_expected ? 'plan' and p_expected ? 'periods') then
    raise exception 'missing revisions' using errcode = '22023';
  end if;
  if cur_plan is distinct from (p_expected->>'plan')::timestamptz or cur_periods is distinct from (p_expected->>'periods')::timestamptz
    then raise exception 'calendar changed' using errcode = 'P0001'; end if;
  insert into public.computo_sync(user_id,storage_key,payload,updated_at)
    values(owner_id,'private-sync-history-v1-' || p_year || '-' || gen_random_uuid(),
      (select jsonb_build_object('plan',case when ykey=any(created_keys) then null else a.payload end,'periods',case when pkey=any(created_keys) then null else b.payload end,'replacedAt',stamp)
         from public.computo_sync a, public.computo_sync b
        where a.user_id=owner_id and a.storage_key=ykey and b.user_id=owner_id and b.storage_key=pkey), stamp);
  if deleting then
    p_plan := '{"__deleted":true}'; p_periods := p_plan;
  end if;
  update public.computo_sync set payload=case when storage_key=ykey then p_plan else p_periods end, updated_at=stamp
    where user_id=owner_id and storage_key in (ykey,pkey);
  return jsonb_build_object('plan',stamp,'periods',stamp);
end;
$$;
revoke all on function public.computo_calendar_commit(integer,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.computo_calendar_commit(integer,jsonb,jsonb,jsonb) to authenticated;
-- Reversión: drop function public.computo_calendar_commit(integer,jsonb,jsonb,jsonb);
-- Fase de medición opcional (no incluida): trigger de solo auditoría que registre upserts directos a metro-year-*/metro-periods-*
-- para saber cuántos clientes antiguos siguen escribiendo; solo después decidir si se bloquean.
