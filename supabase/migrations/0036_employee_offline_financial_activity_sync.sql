-- Permit an approved employee to sync financial activity scoped to their assigned broker.
-- Customer-linked rows must reference a customer owned by that employee.
create or replace function private.employee_can_write_financial_record(
  p_source_table text,
  p_payload jsonb,
  p_broker_uuid uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ref jsonb;
begin
  if v_uid is null
     or p_broker_uuid is distinct from private.current_active_employee_broker_uuid() then
    return false;
  end if;

  case p_source_table
    when 'customer_ledger' then
      return private.employee_owns_customer_ledger(p_payload, p_broker_uuid);
    when 'exchange_transactions', 'account_transactions', 'payments' then
      if coalesce(nullif(p_payload->>'customer_id',''),'0') = '0' then
        return true;
      end if;
      v_ref := p_payload->'_sync_refs'->'customer_id';
      return v_ref is not null and exists (
        select 1 from public.financial_records c
        where c.source_table = 'customers'
          and c.origin_device_id::text = v_ref->>'origin_device_id'
          and c.local_id = v_ref->>'local_id'
          and c.broker_uuid = p_broker_uuid
          and c.payload->>'owner_user_id' = v_uid::text
          and c.deleted_at is null
      );
    when 'transaction_items' then
      v_ref := p_payload->'_sync_refs'->'transaction_id';
      return v_ref is not null and exists (
        select 1 from public.financial_records t
        where t.source_table = 'account_transactions'
          and t.origin_device_id::text = v_ref->>'origin_device_id'
          and t.local_id = v_ref->>'local_id'
          and t.broker_uuid = p_broker_uuid
          and t.created_by = v_uid
          and t.deleted_at is null
      );
    when 'broker_ledger' then
      v_ref := p_payload->'_sync_refs'->'remittance_id';
      return v_ref is not null and exists (
        select 1 from public.financial_records r
        where r.source_table = 'remittances'
          and r.origin_device_id::text = v_ref->>'origin_device_id'
          and r.local_id = v_ref->>'local_id'
          and r.broker_uuid = p_broker_uuid
          and r.deleted_at is null
      );
    when 'broker_exchange_ledger' then
      v_ref := p_payload->'_sync_refs'->'exchange_transaction_id';
      return v_ref is not null and exists (
        select 1 from public.financial_records x
        where x.source_table = 'exchange_transactions'
          and x.origin_device_id::text = v_ref->>'origin_device_id'
          and x.local_id = v_ref->>'local_id'
          and x.broker_uuid = p_broker_uuid
          and x.created_by = v_uid
          and x.deleted_at is null
      );
    when 'broker_payment_ledger' then
      v_ref := p_payload->'_sync_refs'->'payment_id';
      return v_ref is not null and exists (
        select 1 from public.financial_records p
        where p.source_table = 'payments'
          and p.origin_device_id::text = v_ref->>'origin_device_id'
          and p.local_id = v_ref->>'local_id'
          and p.broker_uuid = p_broker_uuid
          and p.created_by = v_uid
          and p.deleted_at is null
      );
    else
      return false;
  end case;
end;
$$;

drop policy if exists "employees create assigned broker financial activity" on public.financial_records;
drop policy if exists "employees update assigned broker financial activity" on public.financial_records;

create policy "employees create assigned broker financial activity"
on public.financial_records
for insert
to authenticated
with check (
  source_table = any (array[
    'customer_ledger','exchange_transactions','account_transactions',
    'transaction_items','payments','broker_ledger',
    'broker_exchange_ledger','broker_payment_ledger'
  ]::text[])
  and deleted_at is null
  and broker_uuid = (select public.current_active_employee_broker_uuid())
  and created_by = (select auth.uid())
  and updated_by = (select auth.uid())
  and (select private.current_user_can_access_source(financial_records.source_table))
  and (select private.employee_can_write_financial_record(financial_records.source_table, financial_records.payload, financial_records.broker_uuid))
  and exists (
    select 1 from public.user_devices d
    where d.user_id = (select auth.uid())
      and d.status = 'approved'
      and d.device_fingerprint = financial_records.origin_device_id::text
  )
);

create policy "employees update assigned broker financial activity"
on public.financial_records
for update
to authenticated
using (
  source_table = any (array[
    'customer_ledger','exchange_transactions','account_transactions',
    'transaction_items','payments','broker_ledger',
    'broker_exchange_ledger','broker_payment_ledger'
  ]::text[])
  and deleted_at is null
  and broker_uuid = (select public.current_active_employee_broker_uuid())
  and (select private.current_user_can_access_source(financial_records.source_table))
  and (select private.employee_can_write_financial_record(financial_records.source_table, financial_records.payload, financial_records.broker_uuid))
  and exists (
    select 1 from public.user_devices d
    where d.user_id = (select auth.uid()) and d.status = 'approved'
  )
)
with check (
  source_table = any (array[
    'customer_ledger','exchange_transactions','account_transactions',
    'transaction_items','payments','broker_ledger',
    'broker_exchange_ledger','broker_payment_ledger'
  ]::text[])
  and deleted_at is null
  and broker_uuid = (select public.current_active_employee_broker_uuid())
  and updated_by = (select auth.uid())
  and (select private.current_user_can_access_source(financial_records.source_table))
  and (select private.employee_can_write_financial_record(financial_records.source_table, financial_records.payload, financial_records.broker_uuid))
  and exists (
    select 1 from public.user_devices d
    where d.user_id = (select auth.uid()) and d.status = 'approved'
  )
);

-- Extend the existing identity guard without weakening its customer, expense,
-- manual-ledger, or remittance restrictions.
do $$
declare
  v_definition text;
  v_marker text := $marker$  IF NEW.source_table IS DISTINCT FROM 'remittances'
     OR NEW.broker_uuid IS DISTINCT FROM v_assigned_broker
     OR NEW.deleted_at IS NOT NULL THEN$marker$;
  v_branch text := $branch$  IF NEW.source_table IN (
       'customer_ledger','exchange_transactions','account_transactions',
       'transaction_items','payments','broker_ledger',
       'broker_exchange_ledger','broker_payment_ledger'
     ) THEN
    IF NEW.broker_uuid IS DISTINCT FROM v_assigned_broker
       OR NEW.deleted_at IS NOT NULL
       OR NOT private.employee_can_write_financial_record(NEW.source_table, NEW.payload, NEW.broker_uuid) THEN
      RAISE EXCEPTION 'Employee financial activity must belong to the assigned broker and permitted customer';
    END IF;
    IF TG_OP = 'INSERT' THEN
      IF NEW.created_by IS DISTINCT FROM (SELECT auth.uid())
         OR NEW.updated_by IS DISTINCT FROM (SELECT auth.uid()) THEN
        RAISE EXCEPTION 'Invalid employee financial activity author';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.source_table IS DISTINCT FROM OLD.source_table
       OR NEW.local_id IS DISTINCT FROM OLD.local_id
       OR NEW.origin_device_id IS DISTINCT FROM OLD.origin_device_id
       OR NEW.broker_id IS DISTINCT FROM OLD.broker_id
       OR NEW.broker_uuid IS DISTINCT FROM OLD.broker_uuid
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.updated_by IS DISTINCT FROM (SELECT auth.uid())
       OR OLD.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Employee financial activity identity cannot be changed';
    END IF;
    RETURN NEW;
  END IF;

$branch$;
begin
  v_definition := pg_get_functiondef('public.guard_employee_financial_record_identity()'::regprocedure);
  if position(v_marker in v_definition) > 0 then
    v_definition := replace(v_definition, v_marker, v_branch || v_marker);
    execute v_definition;
  elsif position('private.employee_can_write_financial_record' in v_definition) = 0 then
    raise exception 'Expected employee identity guard marker was not found; migration stopped.';
  end if;
end;
$$;

-- A broker employee paying a manager-created outgoing remittance may update
-- the status and payment actor metadata, including the timestamp and email.
do $$
declare
  v_definition text;
  v_old text := $old$(NEW.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', '_sync_refs'])
          IS DISTINCT FROM
          (OLD.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', '_sync_refs'])$old$;
  v_new text := $new$(NEW.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', 'paid_by_email', 'paid_at', '_sync_refs'])
          IS DISTINCT FROM
          (OLD.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', 'paid_by_email', 'paid_at', '_sync_refs'])$new$;
begin
  v_definition := pg_get_functiondef('public.guard_employee_financial_record_identity()'::regprocedure);
  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  elsif position(v_new in v_definition) = 0 then
    raise exception 'Expected employee remittance payment comparison was not found; migration stopped.';
  end if;
end;
$$;
