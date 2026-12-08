-- 0012: make canonical broker registration race-safe and prevent source remapping.
-- A device/local broker pair is an immutable identity once linked. Concurrent
-- registration requests for the same pair serialize on a transaction advisory lock.

create or replace function public.admin_register_broker_identity(
  p_source_device_id text,
  p_source_local_id text,
  p_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_device text := trim(p_source_device_id);
  v_local text := trim(p_source_local_id);
begin
  if not public.is_active_admin() then
    raise exception 'Administrator access required';
  end if;
  if p_source_device_id is null or length(v_device) < 16
     or p_source_local_id is null or length(v_local) = 0
     or p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Invalid broker source identity or name';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_device || ':' || v_local, 0)
  );

  select s.broker_uuid into v_id
  from public.broker_account_sources s
  where s.source_device_id = v_device
    and s.source_local_id = v_local
  for update;

  if v_id is not null then
    update public.broker_accounts
    set name = trim(p_name), active = true, updated_at = now()
    where id = v_id;
    return v_id;
  end if;

  select b.id into v_id
  from public.broker_accounts b
  where b.source_device_id = v_device
    and b.source_local_id = v_local
  limit 1
  for update;

  if v_id is null then
    insert into public.broker_accounts(
      name, created_by, active, updated_at, source_device_id, source_local_id
    )
    values(trim(p_name), auth.uid(), true, now(), v_device, v_local)
    returning id into v_id;
  else
    update public.broker_accounts
    set name = trim(p_name), active = true, updated_at = now()
    where id = v_id;
  end if;

  insert into public.broker_account_sources(
    broker_uuid, source_device_id, source_local_id
  )
  values(v_id, v_device, v_local)
  on conflict (source_device_id, source_local_id) do nothing;

  select s.broker_uuid into v_id
  from public.broker_account_sources s
  where s.source_device_id = v_device
    and s.source_local_id = v_local;

  return v_id;
end;
$$;

create or replace function public.admin_link_broker_source(
  p_broker_uuid uuid,
  p_source_device_id text,
  p_source_local_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing uuid;
  v_device text := trim(p_source_device_id);
  v_local text := trim(p_source_local_id);
begin
  if not public.is_active_admin() then
    raise exception 'Administrator access required';
  end if;
  if p_broker_uuid is null
     or p_source_device_id is null or length(v_device) < 16
     or p_source_local_id is null or length(v_local) = 0 then
    raise exception 'Invalid broker source mapping';
  end if;
  if not exists (
    select 1 from public.broker_accounts
    where id = p_broker_uuid and active = true
  ) then
    raise exception 'Active canonical broker not found';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_device || ':' || v_local, 0)
  );

  select s.broker_uuid into v_existing
  from public.broker_account_sources s
  where s.source_device_id = v_device
    and s.source_local_id = v_local
  for update;

  if v_existing is not null then
    if v_existing <> p_broker_uuid then
      raise exception 'This device/local broker is already linked to a different canonical broker';
    end if;
    return;
  end if;

  insert into public.broker_account_sources(
    broker_uuid, source_device_id, source_local_id
  )
  values(p_broker_uuid, v_device, v_local)
  on conflict (source_device_id, source_local_id) do nothing;

  select s.broker_uuid into v_existing
  from public.broker_account_sources s
  where s.source_device_id = v_device
    and s.source_local_id = v_local;

  if v_existing is distinct from p_broker_uuid then
    raise exception 'Concurrent broker source mapping conflict';
  end if;
end;
$$;

revoke all on function public.admin_register_broker_identity(text,text,text) from public;
grant execute on function public.admin_register_broker_identity(text,text,text) to authenticated;
revoke all on function public.admin_link_broker_source(uuid,text,text) from public;
grant execute on function public.admin_link_broker_source(uuid,text,text) to authenticated;
