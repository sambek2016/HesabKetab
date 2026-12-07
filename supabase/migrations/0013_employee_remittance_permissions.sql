-- 0013: server-enforced employee remittance permissions.
-- Employees can read remittances for their assigned canonical broker,
-- create their own outgoing remittances, edit/cancel only their own pending
-- outgoing remittances, and mark assigned-broker incoming remittances as paid.

create or replace function public.current_active_employee_broker_uuid()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.assigned_broker_uuid
  from public.user_profiles p
  where p.user_id = (select auth.uid())
    and p.role = 'employee'
    and p.active = true
    and p.assigned_broker_uuid is not null
  limit 1;
$$;

revoke all on function public.current_active_employee_broker_uuid() from public;
grant execute on function public.current_active_employee_broker_uuid() to authenticated;

drop policy if exists "employee read assigned broker records" on public.financial_records;
drop policy if exists "employee insert assigned broker records" on public.financial_records;
drop policy if exists "employee update assigned broker records" on public.financial_records;
drop policy if exists "employee read canonical broker records" on public.financial_records;
drop policy if exists "employee insert canonical broker records" on public.financial_records;
drop policy if exists "employee update canonical broker records" on public.financial_records;

create policy "employees read assigned broker remittances"
on public.financial_records
for select
to authenticated
using (
  source_table = 'remittances'
  and deleted_at is null
  and broker_uuid = (select public.current_active_employee_broker_uuid())
);

create policy "employees create own outgoing remittances"
on public.financial_records
for insert
to authenticated
with check (
  source_table = 'remittances'
  and deleted_at is null
  and broker_uuid = (select public.current_active_employee_broker_uuid())
  and created_by = (select auth.uid())
  and updated_by = (select auth.uid())
  and payload->>'direction' = 'OUTGOING'
  and payload->>'status' = 'PENDING'
  and payload->>'created_by_user_id' = (select auth.uid())::text
  and payload->>'created_by_role' = 'employee'
);

create policy "employees update permitted remittances"
on public.financial_records
for update
to authenticated
using (
  source_table = 'remittances'
  and deleted_at is null
  and broker_uuid = (select public.current_active_employee_broker_uuid())
)
with check (
  source_table = 'remittances'
  and deleted_at is null
  and broker_uuid = (select public.current_active_employee_broker_uuid())
  and updated_by = (select auth.uid())
);

create or replace function public.guard_employee_financial_record_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_active boolean;
  v_assigned_broker uuid;
  v_display_name text;
  v_expected_payer_name text;
  v_creator_user_id uuid;
  v_creator_role text;
begin
  select p.role, p.active, p.assigned_broker_uuid, p.display_name
    into v_role, v_active, v_assigned_broker, v_display_name
  from public.user_profiles p
  where p.user_id = (select auth.uid());

  if v_role is distinct from 'employee' then
    return new;
  end if;

  if not coalesce(v_active, false) or v_assigned_broker is null then
    raise exception 'Active employee broker assignment required';
  end if;

  if new.source_table is distinct from 'remittances'
     or new.broker_uuid is distinct from v_assigned_broker
     or new.deleted_at is not null then
    raise exception 'Employees may only sync assigned-broker remittances';
  end if;

  if tg_op = 'INSERT' then
    if new.created_by is distinct from (select auth.uid())
       or new.updated_by is distinct from (select auth.uid())
       or new.payload->>'direction' is distinct from 'OUTGOING'
       or new.payload->>'status' is distinct from 'PENDING'
       or new.payload->>'created_by_user_id' is distinct from (select auth.uid())::text then
      raise exception 'Employees may only create their own outgoing pending remittances';
    end if;
    return new;
  end if;

  if new.source_table is distinct from old.source_table
     or new.local_id is distinct from old.local_id
     or new.origin_device_id is distinct from old.origin_device_id
     or new.broker_uuid is distinct from old.broker_uuid
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.updated_by is distinct from (select auth.uid())
     or old.deleted_at is not null then
    raise exception 'Remittance identity and creator cannot be changed';
  end if;

  -- Resolve the original author's role from the trusted profile table.
  begin
    v_creator_user_id := nullif(old.payload->>'created_by_user_id', '')::uuid;
  exception when invalid_text_representation then
    v_creator_user_id := null;
  end;
  v_creator_user_id := coalesce(v_creator_user_id, old.created_by);
  select p.role into v_creator_role
  from public.user_profiles p
  where p.user_id = v_creator_user_id;

  -- Employee may edit or cancel only their own pending outgoing remittance.
  if old.payload->>'direction' = 'OUTGOING'
     and old.payload->>'created_by_user_id' = (select auth.uid())::text
     and v_creator_role = 'employee'
     and old.payload->>'status' = 'PENDING' then
    if new.payload->>'direction' is distinct from 'OUTGOING'
       or new.payload->>'created_by_user_id' is distinct from (select auth.uid())::text
       or new.payload->>'broker_id' is distinct from old.payload->>'broker_id'
       or new.payload->>'paid_by_user_id' is distinct from old.payload->>'paid_by_user_id'
       or new.payload->>'paid_by_name' is distinct from old.payload->>'paid_by_name'
       or new.payload->>'status' is null
       or new.payload->>'status' not in ('PENDING', 'CANCELLED') then
      raise exception 'Employees may only edit or cancel their own pending outgoing remittances';
    end if;
    return new;
  end if;

  -- An admin's OUTGOING remittance is INCOMING from the connected broker's perspective.
  -- The assigned employee may record delivery to the customer, but cannot alter its details.
  if old.payload->>'direction' = 'OUTGOING'
     and v_creator_role = 'admin'
     and old.payload->>'status' = 'PENDING'
     and new.payload->>'status' = 'PAID'
     and new.payload->>'paid_by_user_id' = (select auth.uid())::text then
    v_expected_payer_name := coalesce(
      nullif(v_display_name, ''),
      nullif((select auth.jwt())->>'email', ''),
      'کاربر نامشخص'
    );
    if new.payload->>'paid_by_name' is distinct from v_expected_payer_name
       or (new.payload - array['status', 'paid_by_user_id', 'paid_by_name', '_sync_refs'])
          is distinct from
          (old.payload - array['status', 'paid_by_user_id', 'paid_by_name', '_sync_refs']) then
      raise exception 'Payment action may only change payment status and payer identity';
    end if;
    return new;
  end if;

  raise exception 'Employee is not permitted to change this remittance';
end;
$$;

drop trigger if exists trg_guard_employee_financial_record_identity
  on public.financial_records;

create trigger trg_guard_employee_financial_record_identity
before insert or update on public.financial_records
for each row
execute function public.guard_employee_financial_record_identity();
