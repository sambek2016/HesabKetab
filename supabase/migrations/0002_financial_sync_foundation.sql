-- HesabKetab: central financial-record sync foundation
-- Records are stored as JSON snapshots; the app must explicitly map/validate
-- each SQLite table before uploading. No local data is uploaded by this migration.

create table if not exists public.financial_records (
  id uuid primary key default gen_random_uuid(),
  source_table text not null,
  local_id text not null,
  payload jsonb not null,
  broker_id bigint,
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (source_table, local_id)
);

create index if not exists financial_records_broker_updated_idx
  on public.financial_records (broker_id, updated_at desc);
create index if not exists financial_records_table_updated_idx
  on public.financial_records (source_table, updated_at desc);

alter table public.financial_records enable row level security;

grant select, insert, update on public.financial_records to authenticated;

drop policy if exists "admin full access financial records" on public.financial_records;
create policy "admin full access financial records"
on public.financial_records
for all to authenticated
using (public.is_active_admin())
with check (public.is_active_admin());

drop policy if exists "employee read assigned broker records" on public.financial_records;
create policy "employee read assigned broker records"
on public.financial_records
for select to authenticated
using (
  exists (
    select 1 from public.user_profiles p
    where p.user_id = auth.uid()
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
  created_by = auth.uid()
  and updated_by = auth.uid()
  and broker_id is not null
  and exists (
    select 1 from public.user_profiles p
    where p.user_id = auth.uid()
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
  exists (
    select 1 from public.user_profiles p
    where p.user_id = auth.uid()
      and p.active = true
      and p.role = 'employee'
      and p.broker_id is not null
      and p.broker_id = financial_records.broker_id
  )
)
with check (
  updated_by = auth.uid()
  and exists (
    select 1 from public.user_profiles p
    where p.user_id = auth.uid()
      and p.active = true
      and p.role = 'employee'
      and p.broker_id is not null
      and p.broker_id = financial_records.broker_id
  )
);
