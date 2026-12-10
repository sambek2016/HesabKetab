-- One canonical Auth email per employee profile and one approved phone per employee.
alter table public.user_profiles add column if not exists email text;

update public.user_profiles p
set email = u.email,
    updated_at = now()
from auth.users u
where u.id = p.user_id
  and p.email is distinct from u.email;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles(user_id, email, display_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'display_name',''), 'employee')
  on conflict (user_id) do update
    set email = excluded.email,
        updated_at = now();
  return new;
end;
$$;

create or replace function public.sync_auth_user_email_to_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.user_profiles
  set email = new.email, updated_at = now()
  where user_id = new.id;
  return new;
end;
$$;
revoke all on function public.sync_auth_user_email_to_profile() from public, anon, authenticated;

drop trigger if exists sync_auth_user_email_to_profile on auth.users;
create trigger sync_auth_user_email_to_profile
after update of email on auth.users
for each row when (old.email is distinct from new.email)
execute procedure public.sync_auth_user_email_to_profile();

-- Preserve the most recently used approved phone for each employee; revoke older duplicates.
with ranked_employee_devices as (
  select d.id,
         row_number() over (
           partition by d.user_id
           order by d.last_seen_at desc nulls last,
                    d.approved_at desc nulls last,
                    d.requested_at desc,
                    d.id
         ) as rn
  from public.user_devices d
  join public.user_profiles p on p.user_id = d.user_id
  where p.role = 'employee' and d.status = 'approved'
)
update public.user_devices d
set status = 'revoked', approved_at = null
where d.id in (select id from ranked_employee_devices where rn > 1);

create or replace function public.enforce_single_employee_device()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'approved'
     and exists (select 1 from public.user_profiles p where p.user_id = new.user_id and p.role = 'employee')
     and exists (
       select 1 from public.user_devices d
       where d.user_id = new.user_id and d.status = 'approved' and d.id is distinct from new.id
     )
  then
    raise exception 'This employee already has an approved phone. Revoke the previous phone first.';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_single_employee_device() from public, anon, authenticated;

drop trigger if exists enforce_single_employee_device on public.user_devices;
create trigger enforce_single_employee_device
before insert or update of user_id, status on public.user_devices
for each row execute procedure public.enforce_single_employee_device();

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
  v_user_count integer;
  v_user_history integer;
  v_status text;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if p_device_fingerprint is null or length(trim(p_device_fingerprint)) < 16 then
    raise exception 'Invalid device fingerprint';
  end if;

  perform pg_advisory_xact_lock(hashtext('hesabketab-device-limit'));

  select role, active into v_role, v_active
  from public.user_profiles where user_id = v_user;
  if not found or not v_active then
    raise exception 'Account is inactive or profile is missing';
  end if;

  select status into v_status
  from public.user_devices
  where user_id = v_user and device_fingerprint = p_device_fingerprint
  for update;

  if v_role = 'employee' then
    select count(*)::integer into v_user_count
    from public.user_devices where user_id = v_user and status = 'approved';
    select count(*)::integer into v_user_history
    from public.user_devices where user_id = v_user;

    if v_status = 'approved' then
      update public.user_devices
      set last_seen_at = now(),
          device_label = coalesce(nullif(trim(p_device_label), ''), device_label)
      where user_id = v_user and device_fingerprint = p_device_fingerprint;
      v_user_count := greatest(v_user_count, 1);
    elsif v_user_history = 0 then
      insert into public.user_devices(user_id, device_fingerprint, device_label, status, approved_at, last_seen_at)
      values(v_user, p_device_fingerprint, coalesce(nullif(trim(p_device_label), ''), 'Android device'), 'approved', now(), now())
      on conflict(user_id, device_fingerprint) do update
        set status = 'approved', approved_at = now(), last_seen_at = now(), device_label = excluded.device_label;
      v_status := 'approved';
      v_user_count := 1;
    else
      insert into public.user_devices(user_id, device_fingerprint, device_label, status)
      values(v_user, p_device_fingerprint, coalesce(nullif(trim(p_device_label), ''), 'Android device'), 'pending')
      on conflict(user_id, device_fingerprint) do update
        set device_label = excluded.device_label, status = 'pending', approved_at = null;
      v_status := 'pending';
    end if;

    return query select coalesce(v_status, 'pending'), coalesce(v_user_count, 0), 1;
    return;
  end if;

  select max_devices into v_limit
  from public.device_access_settings where singleton = true;
  if v_limit is null then v_limit := 5; end if;
  select count(*)::integer into v_count from public.user_devices where status = 'approved';

  if v_status = 'approved' then
    update public.user_devices
    set last_seen_at = now(), device_label = coalesce(nullif(trim(p_device_label), ''), device_label)
    where user_id = v_user and device_fingerprint = p_device_fingerprint;
  elsif v_count < v_limit then
    insert into public.user_devices(user_id, device_fingerprint, device_label, status, approved_at, last_seen_at)
    values(v_user, p_device_fingerprint, coalesce(nullif(trim(p_device_label), ''), 'Android device'), 'approved', now(), now())
    on conflict(user_id, device_fingerprint) do update
      set status = 'approved', approved_at = now(), last_seen_at = now(), device_label = excluded.device_label;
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

create or replace function public.admin_set_device_status(p_device_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_count integer;
  v_target_user uuid;
  v_target_role text;
begin
  if not public.is_active_admin() then raise exception 'Administrator access required'; end if;
  if p_status not in ('approved','revoked','pending') then raise exception 'Invalid device status'; end if;
  perform pg_advisory_xact_lock(hashtext('hesabketab-device-limit'));

  select d.user_id, p.role into v_target_user, v_target_role
  from public.user_devices d
  join public.user_profiles p on p.user_id = d.user_id
  where d.id = p_device_id;
  if not found then raise exception 'Device not found'; end if;

  if p_status = 'approved' and v_target_role = 'employee'
     and exists (
       select 1 from public.user_devices d
       where d.user_id = v_target_user and d.status = 'approved' and d.id <> p_device_id
     )
  then
    raise exception 'این کارمند هنوز یک گوشی تأییدشده دارد؛ ابتدا دسترسی گوشی قبلی را لغو کنید.';
  end if;

  select max_devices into v_limit from public.device_access_settings where singleton = true;
  select count(*)::integer into v_count from public.user_devices where status = 'approved';

  if p_status = 'approved' then
    if not exists(select 1 from public.user_devices where id = p_device_id) then raise exception 'Device not found'; end if;
    if not exists(select 1 from public.user_devices where id = p_device_id and status = 'approved')
       and v_count >= coalesce(v_limit, 5) then
      raise exception 'Device limit reached (%)', coalesce(v_limit, 5);
    end if;
    update public.user_devices set status = 'approved', approved_at = now() where id = p_device_id;
  else
    update public.user_devices set status = p_status, approved_at = null where id = p_device_id;
  end if;
end;
$$;
revoke all on function public.admin_set_device_status(uuid,text) from public;
grant execute on function public.admin_set_device_status(uuid,text) to authenticated;
