-- 0006: safe administrator controls for device approvals and device limit.
create or replace function public.admin_set_device_status(p_device_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_limit integer; v_count integer;
begin
 if not public.is_active_admin() then raise exception 'Administrator access required'; end if;
 if p_status not in ('approved','revoked','pending') then raise exception 'Invalid device status'; end if;
 perform pg_advisory_xact_lock(hashtext('hesabketab-device-limit'));
 select max_devices into v_limit from public.device_access_settings where singleton=true;
 select count(*)::integer into v_count from public.user_devices where status='approved';
 if p_status='approved' then
  if not exists(select 1 from public.user_devices where id=p_device_id) then raise exception 'Device not found'; end if;
  if not exists(select 1 from public.user_devices where id=p_device_id and status='approved') and v_count>=v_limit then
   raise exception 'Device limit reached (% approved)',v_limit;
  end if;
  update public.user_devices set status='approved',approved_at=now() where id=p_device_id;
 else
  update public.user_devices set status=p_status,approved_at=null where id=p_device_id;
  if not found then raise exception 'Device not found'; end if;
 end if;
end;
$$;
revoke all on function public.admin_set_device_status(uuid,text) from public;
grant execute on function public.admin_set_device_status(uuid,text) to authenticated;

create or replace function public.admin_set_device_limit(p_limit integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_count integer;
begin
 if not public.is_active_admin() then raise exception 'Administrator access required'; end if;
 if p_limit<1 or p_limit>100 then raise exception 'Device limit must be between 1 and 100'; end if;
 perform pg_advisory_xact_lock(hashtext('hesabketab-device-limit'));
 select count(*)::integer into v_count from public.user_devices where status='approved';
 if p_limit<v_count then raise exception 'Current approved devices (%) exceed requested limit',v_count; end if;
 update public.device_access_settings set max_devices=p_limit,updated_at=now() where singleton=true;
end;
$$;
revoke all on function public.admin_set_device_limit(integer) from public;
grant execute on function public.admin_set_device_limit(integer) to authenticated;
