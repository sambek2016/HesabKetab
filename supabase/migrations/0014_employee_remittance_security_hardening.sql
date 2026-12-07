-- 0014: harden employee remittance RLS and record identity.
-- This migration fixes the initial employee insert policy (the client does not
-- send created_by_role), requires an approved device for all employee access,
-- and prevents changing immutable financial_records columns during updates.

drop policy if exists "employees read assigned broker remittances" on public.financial_records;
create policy "employees read assigned broker remittances"
on public.financial_records
for select
to authenticated
using (
  source_table = 'remittances'
  and deleted_at is null
  and broker_uuid = (select public.current_active_employee_broker_uuid())
  and exists (
    select 1
    from public.user_devices d
    where d.user_id = (select auth.uid())
      and d.status = 'approved'
  )
);

drop policy if exists "employees create own outgoing remittances" on public.financial_records;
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
  and exists (
    select 1
    from public.user_devices d
    where d.user_id = (select auth.uid())
      and d.status = 'approved'
      and d.device_fingerprint = financial_records.origin_device_id::text
  )
);

drop policy if exists "employees update permitted remittances" on public.financial_records;
create policy "employees update permitted remittances"
on public.financial_records
for update
to authenticated
using (
  source_table = 'remittances'
  and deleted_at is null
  and broker_uuid = (select public.current_active_employee_broker_uuid())
  and exists (
    select 1
    from public.user_devices d
    where d.user_id = (select auth.uid())
      and d.status = 'approved'
  )
)
with check (
  source_table = 'remittances'
  and deleted_at is null
  and broker_uuid = (select public.current_active_employee_broker_uuid())
  and updated_by = (select auth.uid())
  and exists (
    select 1
    from public.user_devices d
    where d.user_id = (select auth.uid())
      and d.status = 'approved'
  )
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

  if new.id is distinct from old.id
     or new.source_table is distinct from old.source_table
     or new.local_id is distinct from old.local_id
     or new.origin_device_id is distinct from old.origin_device_id
     or new.broker_id is distinct from old.broker_id
     or new.broker_uuid is distinct from old.broker_uuid
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.updated_by is distinct from (select auth.uid())
     or old.deleted_at is not null then
    raise exception 'Remittance identity and creator cannot be changed';
  end if;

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

  -- An admin OUTGOING remittance is INCOMING from the connected broker's view.
  -- The assigned employee may mark delivery to the customer, but cannot edit details.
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
