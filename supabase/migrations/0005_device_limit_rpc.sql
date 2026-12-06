-- 0005: enforce a global approved-device limit and register devices safely.
-- Apply this migration in the Supabase SQL Editor before enabling the app-side gate.

create or replace function public.request_my_device(
  p_device_fingerprint text,
  p_device_label text default 'Android device'
)
returns table(device_status text, approved_count integer, device_limit integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_active boolean;
  v_limit integer;
  v_count integer;
  v_status text;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;
  if p_device_fingerprint is null or length(trim(p_device_fingerprint)) < 16 then
    raise exception 'Invalid device fingerprint';
  end if;

  perform pg_advisory_xact_lock(hashtext('hesabketab-device-limit'));

  select role, active into v_role, v_active
  from public.user_profiles where user_id = v_user;

  if not found or not v_active then
    raise exception 'Account is inactive or profile is missing';
  end if;

  select max_devices into v_limit
  from public.device_access_settings where singleton = true;
  if v_limit is null then v_limit := 5; end if;

  select status into v_status
  from public.user_devices
  where user_id = v_user and device_fingerprint = p_device_fingerprint
  for update;

  select count(*)::integer into v_count
  from public.user_devices where status = 'approved';

  if v_status = 'approved' then
    update public.user_devices
      set last_seen_at = now(), device_label = coalesce(nullif(trim(p_device_label), ''), device_label)
      where user_id = v_user and device_fingerprint = p_device_fingerprint;
  elsif v_count < v_limit then
    insert into public.user_devices(user_id, device_fingerprint, device_label, status, approved_at, last_seen_at)
    values(v_user, p_device_fingerprint, coalesce(nullif(trim(p_device_label), ''), 'Android device'), 'approved', now(), now())
    on conflict(user_id, device_fingerprint) do update
      set status = 'approved', approved_at = now(), last_seen_at = now(),
          device_label = excluded.device_label;
    v_status := 'approved';
    v_count := v_count + 1;
  else
    insert into public.user_devices(user_id, device_fingerprint, device_label, status)
    values(v_user, p_device_fingerprint, coalesce(nullif(trim(p_device_label), ''), 'Android device'), 'pending')
    on conflict(user_id, device_fingerprint) do update
      set device_label = excluded.device_label, status = 'pending', approved_at = null;
    v_status := 'pending';
  end if;

  return query select v_status, v_count, v_limit;
end;
$$;

revoke all on function public.request_my_device(text,text) from public;
grant execute on function public.request_my_device(text,text) to authenticated;

-- Admins can list all device requests; users can only see their own.
drop policy if exists "users read own device requests" on public.user_devices;
create policy "users read own device requests" on public.user_devices
for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_active_admin()));
