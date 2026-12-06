-- Tighten employee financial-record scope before enabling app uploads.
-- Employees may sync only rows from broker-owned tables and the broker_id
-- inside the JSON payload must match their assigned broker.

drop policy if exists "employee read assigned broker records" on public.financial_records;
create policy "employee read assigned broker records"
on public.financial_records
for select to authenticated
using (
  source_table in ('remittances','payments','broker_ledger','broker_exchange_ledger','broker_payment_ledger')
  and exists (
    select 1 from public.user_profiles p
    where p.user_id = (select auth.uid())
      and p.active = true
      and p.role = 'employee'
      and p.broker_id is not null
      and p.broker_id = financial_records.broker_id
  )
);

drop policy if exists "employee insert assigned broker records" on public.financial_records;
create policy "employee insert assigned broker records"
on public.financial_records
for insert to authenticated
with check (
  source_table in ('remittances','payments','broker_ledger','broker_exchange_ledger','broker_payment_ledger')
  and created_by = (select auth.uid())
  and updated_by = (select auth.uid())
  and broker_id is not null
  and (payload->>'broker_id') ~ '^[0-9]+$'
  and (payload->>'broker_id')::bigint = broker_id
  and exists (
    select 1 from public.user_profiles p
    where p.user_id = (select auth.uid())
      and p.active = true
      and p.role = 'employee'
      and p.broker_id = financial_records.broker_id
  )
);

drop policy if exists "employee update assigned broker records" on public.financial_records;
create policy "employee update assigned broker records"
on public.financial_records
for update to authenticated
using (
  source_table in ('remittances','payments','broker_ledger','broker_exchange_ledger','broker_payment_ledger')
  and exists (
    select 1 from public.user_profiles p
    where p.user_id = (select auth.uid())
      and p.active = true
      and p.role = 'employee'
      and p.broker_id is not null
      and p.broker_id = financial_records.broker_id
  )
)
with check (
  source_table in ('remittances','payments','broker_ledger','broker_exchange_ledger','broker_payment_ledger')
  and updated_by = (select auth.uid())
  and broker_id is not null
  and (payload->>'broker_id') ~ '^[0-9]+$'
  and (payload->>'broker_id')::bigint = broker_id
  and exists (
    select 1 from public.user_profiles p
    where p.user_id = (select auth.uid())
      and p.active = true
      and p.role = 'employee'
      and p.broker_id = financial_records.broker_id
  )
);
