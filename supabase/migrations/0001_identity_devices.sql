-- HesabKetab: secure identity and device-control foundation
-- Apply in Supabase SQL Editor. This migration does not sync financial data yet.

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'employee' check (role in ('admin','employee')),
  broker_id bigint,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.device_access_settings (
  singleton boolean primary key default true check (singleton),
  max_devices integer not null default 5 check (max_devices > 0),
  updated_at timestamptz not null default now()
);
insert into public.device_access_settings(singleton,max_devices)
values (true,5) on conflict (singleton) do nothing;

create table if not exists public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_fingerprint text not null,
  device_label text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','revoked')),
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  last_seen_at timestamptz,
  unique(user_id, device_fingerprint)
);

create or replace function public.is_active_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_profiles p
    where p.user_id = (select auth.uid())
      and p.role = 'admin' and p.active = true
  );
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles(user_id, display_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name',''), 'employee')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_hesabketab on auth.users;
create trigger on_auth_user_created_hesabketab
after insert on auth.users
for each row execute procedure public.handle_new_auth_user();

alter table public.user_profiles enable row level security;
alter table public.device_access_settings enable row level security;
alter table public.user_devices enable row level security;

drop policy if exists "profile read self or admin" on public.user_profiles;
create policy "profile read self or admin" on public.user_profiles
for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_active_admin()));

drop policy if exists "admin manage profiles" on public.user_profiles;
create policy "admin manage profiles" on public.user_profiles
for all to authenticated
using ((select public.is_active_admin()))
with check ((select public.is_active_admin()));

drop policy if exists "users read own device requests" on public.user_devices;
create policy "users read own device requests" on public.user_devices
for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_active_admin()));

drop policy if exists "users request own device" on public.user_devices;
create policy "users request own device" on public.user_devices
for insert to authenticated
with check (user_id = (select auth.uid()) and status = 'pending');

drop policy if exists "admin manage devices" on public.user_devices;
create policy "admin manage devices" on public.user_devices
for update to authenticated
using ((select public.is_active_admin()))
with check ((select public.is_active_admin()));

drop policy if exists "admin read device settings" on public.device_access_settings;
create policy "admin read device settings" on public.device_access_settings
for select to authenticated
using ((select public.is_active_admin()));

drop policy if exists "admin update device settings" on public.device_access_settings;
create policy "admin update device settings" on public.device_access_settings
for update to authenticated
using ((select public.is_active_admin()))
with check ((select public.is_active_admin()));

-- IMPORTANT: The first administrator must be promoted manually by the project owner
-- in SQL Editor after creating their Auth account:
-- update public.user_profiles set role='admin' where user_id='YOUR-AUTH-USER-UUID';
-- Set broker_id on employee profiles to bind them to their own broker account.
