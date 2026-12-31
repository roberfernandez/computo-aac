-- CANDIDATA · NO APLICADA · no modifica datos existentes.
-- Generaliza public.computo_calendar_swap (20261224190104): compara los sellos updated_at de las dos filas del año
-- y las escribe a la vez. Los clientes antiguos siguen usando el upsert REST de siempre.
create or replace function public.computo_calendar_commit(
  p_year integer, p_expected jsonb, p_plan jsonb, p_periods jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  created_keys text[];
  owner_id uuid := auth.uid();
  ykey text := 'metro-year-' || p_year;
  pkey text := 'metro-periods-' || p_year;
  cur_plan timestamptz; cur_periods timestamptz; stamp timestamptz := clock_timestamp();
begin
  if owner_id is null or not exists (select 1 from public.solicitudes_acceso s where s.user_id=owner_id and s.estado='aprobado') then
    raise insufficient_privilege;
  end if;
  if p_year is null or p_year not between 2000 and 2100 or jsonb_typeof(p_plan) is distinct from 'object'
     or jsonb_typeof(p_periods) is distinct from 'array' then raise exception 'invalid request'; end if;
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
