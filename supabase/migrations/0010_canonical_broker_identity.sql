-- 0010: introduce canonical, cross-device broker identities.
-- This is a foundation only: the app must populate broker_uuid and assign
-- user_profiles.assigned_broker_uuid before employee financial access can work.

create table if not exists public.broker_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint broker_accounts_name_not_blank check (length(trim(name)) > 0)
);

alter table public.user_profiles
  add column if not exists assigned_broker_uuid uuid
  references public.broker_accounts(id) on delete set null;

alter table public.financial_records
  add column if not exists broker_uuid uuid
  references public.broker_accounts(id) on delete set null;

create index if not exists idx_financial_records_broker_uuid
  on public.financial_records(broker_uuid, source_table);

create index if not exists idx_user_profiles_assigned_broker_uuid
  on public.user_profiles(assigned_broker_uuid);

alter table public.broker_accounts enable row level security;

drop policy if exists "admins manage broker accounts" on public.broker_accounts;
create policy "admins manage broker accounts"
  on public.broker_accounts
  for all
  to authenticated
  using ((select public.is_active_admin()))
  with check ((select public.is_active_admin()));

drop policy if exists "employees read assigned broker account" on public.broker_accounts;
create policy "employees read assigned broker account"
  on public.broker_accounts
  for select
  to authenticated
  using (
    active = true
    and exists (
      select 1
      from public.user_profiles p
      where p.user_id = (select auth.uid())
        and p.role = 'employee'
        and p.active = true
        and p.assigned_broker_uuid = broker_accounts.id
    )
  );

-- Employee access is deliberately limited to broker-scoped tables.
-- Legacy integer broker_id is NOT trusted because it is local to each device.
drop policy if exists "employee read assigned broker records" on public.financial_records;
drop policy if exists "employee insert assigned broker records" on public.financial_records;
drop policy if exists "employee update assigned broker records" on public.financial_records;

create policy "employee read canonical broker records"
  on public.financial_records
  for select
  to authenticated
  using (
    source_table in (
      'brokers',
      'remittances',
      'payments',
      'broker_ledger',
      'broker_exchange_ledger',
      'broker_payment_ledger'
    )
    and broker_uuid is not null
    and exists (
      select 1
      from public.user_profiles p
      where p.user_id = (select auth.uid())
        and p.role = 'employee'
        and p.active = true
        and p.assigned_broker_uuid = financial_records.broker_uuid
    )
  );

create policy "employee insert canonical broker records"
  on public.financial_records
  for insert
  to authenticated
  with check (
    source_table in (
      'brokers',
      'remittances',
      'payments',
      'broker_ledger',
      'broker_exchange_ledger',
      'broker_payment_ledger'
    )
    and broker_uuid is not null
    and created_by = (select auth.uid())
    and updated_by = (select auth.uid())
    and exists (
      select 1
      from public.user_profiles p
      where p.user_id = (select auth.uid())
        and p.role = 'employee'
        and p.active = true
        and p.assigned_broker_uuid = financial_records.broker_uuid
    )
  );

create policy "employee update canonical broker records"
  on public.financial_records
  for update
  to authenticated
  using (
    source_table in (
      'brokers',
      'remittances',
      'payments',
      'broker_ledger',
      'broker_exchange_ledger',
      'broker_payment_ledger'
    )
    and broker_uuid is not null
    and exists (
      select 1
      from public.user_profiles p
      where p.user_id = (select auth.uid())
        and p.role = 'employee'
        and p.active = true
        and p.assigned_broker_uuid = financial_records.broker_uuid
    )
  )
  with check (
    source_table in (
      'brokers',
      'remittances',
      'payments',
      'broker_ledger',
      'broker_exchange_ledger',
      'broker_payment_ledger'
    )
    and broker_uuid is not null
    and updated_by = (select auth.uid())
    and exists (
      select 1
      from public.user_profiles p
      where p.user_id = (select auth.uid())
        and p.role = 'employee'
        and p.active = true
        and p.assigned_broker_uuid = financial_records.broker_uuid
    )
  );

-- No employee DELETE policy is created. The admin policy from the earlier
-- schema remains in force. Employees remain unable to sync financial rows
-- until the app supplies canonical broker_uuid values.
