-- 0016: stable broker identity aliases across devices.
-- A broker may have different local SQLite IDs on different phones. Store
-- every (device, local broker ID) as an alias of one canonical broker UUID.

create table if not exists public.broker_account_sources (
  id uuid primary key default gen_random_uuid(),
  broker_uuid uuid not null references public.broker_accounts(id) on delete cascade,
  source_device_id text not null,
  source_local_id text not null,
  created_at timestamptz not null default now(),
  unique (source_device_id, source_local_id)
);

alter table public.broker_account_sources enable row level security;

drop policy if exists "admins manage broker account sources" on public.broker_account_sources;
create policy "admins manage broker account sources"
  on public.broker_account_sources
  for all to authenticated
  using ((select public.is_active_admin()))
  with check ((select public.is_active_admin()));

-- Backfill aliases from the first-device identity columns added in migration 0011.
insert into public.broker_account_sources(broker_uuid, source_device_id, source_local_id)
select id, source_device_id, source_local_id
from public.broker_accounts
where source_device_id is not null and source_local_id is not null
on conflict (source_device_id, source_local_id) do nothing;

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
  if p_source_device_id is null or length(trim(p_source_device_id)) < 16
     or p_source_local_id is null or length(trim(p_source_local_id)) = 0
     or p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Invalid broker source identity or name';
  end if;

  select broker_uuid into v_id
  from public.broker_account_sources
  where source_device_id = trim(p_source_device_id)
    and source_local_id = trim(p_source_local_id);

  if v_id is not null then
    update public.broker_accounts
    set name = trim(p_name), active = true, updated_at = now()
    where id = v_id;
    return v_id;
  end if;

  -- Preserve a broker identity already registered by the legacy RPC.
  select id into v_id
  from public.broker_accounts
  where source_device_id = trim(p_source_device_id)
    and source_local_id = trim(p_source_local_id)
  limit 1;

  if v_id is null then
    insert into public.broker_accounts(name, created_by, active, updated_at)
    values(trim(p_name), auth.uid(), true, now())
    returning id into v_id;
  end if;

  insert into public.broker_account_sources(broker_uuid, source_device_id, source_local_id)
  values(v_id, trim(p_source_device_id), trim(p_source_local_id))
  on conflict (source_device_id, source_local_id)
  do update set broker_uuid = excluded.broker_uuid;

  return v_id;
end;
$$;

revoke all on function public.admin_register_broker_identity(text,text,text) from public;
grant execute on function public.admin_register_broker_identity(text,text,text) to authenticated;

-- Admin-only explicit linking: use this after confirming two local broker rows
-- represent the same real-world broker. It never guesses based on the name.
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
begin
  if not public.is_active_admin() then
    raise exception 'Administrator access required';
  end if;
  if p_broker_uuid is null
     or p_source_device_id is null or length(trim(p_source_device_id)) < 16
     or p_source_local_id is null or length(trim(p_source_local_id)) = 0 then
    raise exception 'Invalid broker source mapping';
  end if;
  if not exists (select 1 from public.broker_accounts where id = p_broker_uuid and active = true) then
    raise exception 'Active canonical broker not found';
  end if;

  insert into public.broker_account_sources(broker_uuid, source_device_id, source_local_id)
  values(p_broker_uuid, trim(p_source_device_id), trim(p_source_local_id))
  on conflict (source_device_id, source_local_id)
  do update set broker_uuid = excluded.broker_uuid;
end;
$$;

revoke all on function public.admin_link_broker_source(uuid,text,text) from public;
grant execute on function public.admin_link_broker_source(uuid,text,text) to authenticated;
