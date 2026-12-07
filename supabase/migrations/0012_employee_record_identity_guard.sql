-- 0012: prevent employees from changing the identity or ownership of
-- canonical financial rows after they have been created.
-- Employee soft-deletes are also denied; deletion remains an administrator task.

create or replace function public.guard_employee_financial_record_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_role text;
  v_active boolean;
  v_assigned_broker uuid;
begin
  select role, active, assigned_broker_uuid
    into v_role, v_active, v_assigned_broker
  from public.user_profiles
  where user_id = (select auth.uid());

  if v_role = 'employee' then
    if not v_active or v_assigned_broker is null then
      raise exception 'Active employee broker assignment required';
    end if;

    if new.source_table not in (
      'brokers',
      'remittances',
      'payments',
      'broker_ledger',
      'broker_exchange_ledger',
      'broker_payment_ledger'
    ) then
      raise exception 'This record type is not available to employees';
    end if;

    if new.broker_uuid is distinct from v_assigned_broker then
      raise exception 'Employee can only write records for the assigned broker';
    end if;

    if tg_op = 'INSERT' then
      if new.created_by is distinct from (select auth.uid())
         or new.updated_by is distinct from (select auth.uid()) then
        raise exception 'Invalid record author';
      end if;
    else
      if old.broker_uuid is distinct from v_assigned_broker
         or new.broker_uuid is distinct from old.broker_uuid
         or new.source_table is distinct from old.source_table
         or new.local_id is distinct from old.local_id
         or new.origin_device_id is distinct from old.origin_device_id
         or new.created_by is distinct from old.created_by then
        raise exception 'Financial record identity and ownership cannot be changed';
      end if;

      if old.deleted_at is null and new.deleted_at is not null then
        raise exception 'Employees cannot delete financial records';
      end if;

      if new.updated_by is distinct from (select auth.uid()) then
        raise exception 'Invalid record editor';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_employee_financial_record_identity
  on public.financial_records;

create trigger trg_guard_employee_financial_record_identity
before insert or update on public.financial_records
for each row
execute function public.guard_employee_financial_record_identity();
