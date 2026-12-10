-- 0033: bind employee remittance actions to the verified Auth email as an
-- auditable identity, while retaining auth.uid() as the immutable account key.
create or replace function public.guard_employee_remittance_actor_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_profile_email text;
  v_jwt_email text;
  v_actor_email text;
begin
  select p.role, lower(btrim(p.email))
    into v_role, v_profile_email
  from public.user_profiles p
  where p.user_id = (select auth.uid());

  if v_role is distinct from 'employee' then
    return new;
  end if;

  v_jwt_email := lower(btrim(coalesce((select auth.jwt())->>'email', '')));

  if old.payload->>'status' is distinct from new.payload->>'status'
     and new.payload->>'status' = 'PAID' then
    v_actor_email := lower(btrim(coalesce(new.payload->>'paid_by_email', '')));
    if v_jwt_email = '' or v_profile_email is distinct from v_jwt_email
       or v_actor_email is distinct from v_jwt_email
       or new.payload->>'paid_by_user_id' is distinct from (select auth.uid())::text then
      raise exception 'Payment actor must match the authenticated employee email and account';
    end if;
  elsif old.payload->>'status' is distinct from new.payload->>'status'
     and new.payload->>'status' = 'CANCELLED' then
    v_actor_email := lower(btrim(coalesce(new.payload->>'cancelled_by_email', '')));
    if v_jwt_email = '' or v_profile_email is distinct from v_jwt_email
       or v_actor_email is distinct from v_jwt_email
       or new.payload->>'cancelled_by_user_id' is distinct from (select auth.uid())::text then
      raise exception 'Cancellation actor must match the authenticated employee email and account';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_employee_remittance_actor_email() from public;
grant execute on function public.guard_employee_remittance_actor_email() to authenticated;

drop trigger if exists trg_b_employee_remittance_actor_email on public.financial_records;
create trigger trg_b_employee_remittance_actor_email
before update on public.financial_records
for each row
execute function public.guard_employee_remittance_actor_email();
