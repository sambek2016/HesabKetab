-- 0015: preserve and validate the identity of the employee who cancels a remittance.
-- Admin cancellation identity is recorded by the app as role='admin'.
-- Employee cancellation identity is independently checked here on the server.

create or replace function public.guard_employee_remittance_cancellation_actor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_active boolean;
  v_display_name text;
  v_expected_name text;
begin
  select p.role, p.active, p.display_name
    into v_role, v_active, v_display_name
  from public.user_profiles p
  where p.user_id = (select auth.uid());

  if v_role is distinct from 'employee' then
    return new;
  end if;

  if not coalesce(v_active, false) then
    raise exception 'Active employee account required';
  end if;

  if tg_op = 'INSERT' then
    if new.payload ? 'cancelled_by_user_id'
       or new.payload ? 'cancelled_by_name'
       or new.payload ? 'cancelled_by_role' then
      if nullif(new.payload->>'cancelled_by_user_id', '') is not null
         or nullif(new.payload->>'cancelled_by_name', '') is not null
         or nullif(new.payload->>'cancelled_by_role', '') is not null then
        raise exception 'A new remittance cannot contain cancellation identity';
      end if;
    end if;
    return new;
  end if;

  if old.payload->>'status' = 'PENDING'
     and new.payload->>'status' = 'CANCELLED' then
    v_expected_name := coalesce(
      nullif(v_display_name, ''),
      nullif((select auth.jwt())->>'email', ''),
      'کاربر نامشخص'
    );
    if new.payload->>'cancelled_by_user_id' is distinct from (select auth.uid())::text
       or new.payload->>'cancelled_by_role' is distinct from 'employee'
       or new.payload->>'cancelled_by_name' is distinct from v_expected_name then
      raise exception 'Cancellation must identify the acting employee';
    end if;
  else
    if new.payload->>'cancelled_by_user_id' is distinct from old.payload->>'cancelled_by_user_id'
       or new.payload->>'cancelled_by_name' is distinct from old.payload->>'cancelled_by_name'
       or new.payload->>'cancelled_by_role' is distinct from old.payload->>'cancelled_by_role' then
      raise exception 'Cancellation identity cannot be changed';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_employee_remittance_cancellation_actor() from public;
grant execute on function public.guard_employee_remittance_cancellation_actor() to authenticated;

drop trigger if exists trg_a_employee_remittance_cancellation_actor
  on public.financial_records;

create trigger trg_a_employee_remittance_cancellation_actor
before insert or update on public.financial_records
for each row
execute function public.guard_employee_remittance_cancellation_actor();
