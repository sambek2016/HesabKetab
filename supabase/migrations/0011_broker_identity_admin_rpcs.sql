-- 0011: canonical identity for local broker rows and admin assignment RPCs.
-- Local integer broker IDs are device-specific and must never be used as
-- cross-device authorization identifiers.

alter table public.broker_accounts
  add column if not exists source_device_id text,
  add column if not exists source_local_id text;

create unique index if not exists uq_broker_accounts_source_identity
  on public.broker_accounts(source_device_id, source_local_id)
  where source_device_id is not null and source_local_id is not null;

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
begin
  if not public.is_active_admin() then
    raise exception 'Administrator access required';
  end if;
  if p_source_device_id is null or length(trim(p_source_device_id)) < 16 then
    raise exception 'Invalid source device identity';
  end if;
  if p_source_local_id is null or length(trim(p_source_local_id)) = 0 then
    raise exception 'Invalid local broker identity';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Broker name is required';
  end if;

  insert into public.broker_accounts(source_device_id, source_local_id, name, created_by, active, updated_at)
  values(trim(p_source_device_id), trim(p_source_local_id), trim(p_name), auth.uid(), true, now())
  on conflict (source_device_id, source_local_id)
    where source_device_id is not null and source_local_id is not null
  do update set name = excluded.name, active = true, updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.admin_register_broker_identity(text,text,text) from public;
grant execute on function public.admin_register_broker_identity(text,text,text) to authenticated;

create or replace function public.admin_assign_employee_broker(
  p_employee_user_id uuid,
  p_broker_uuid uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_admin() then
    raise exception 'Administrator access required';
  end if;
  if not exists (
    select 1 from public.user_profiles
    where user_id = p_employee_user_id and role = 'employee'
  ) then
    raise exception 'Employee account not found';
  end if;
  if not exists (
    select 1 from public.broker_accounts
    where id = p_broker_uuid and active = true
  ) then
    raise exception 'Active canonical broker not found';
  end if;

  update public.user_profiles
  set assigned_broker_uuid = p_broker_uuid,
      updated_at = now()
  where user_id = p_employee_user_id;
end;
$$;

revoke all on function public.admin_assign_employee_broker(uuid,uuid) from public;
grant execute on function public.admin_assign_employee_broker(uuid,uuid) to authenticated;

-- Only the RPCs above can create canonical broker identities or change
-- employee assignments. RLS policies from migration 0010 remain in force.
