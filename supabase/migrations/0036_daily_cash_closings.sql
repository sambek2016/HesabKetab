create table if not exists public.daily_cash_closings (
 id uuid primary key default gen_random_uuid(),
 close_date date not null,
 scope_type text not null check (scope_type in ('center','broker')),
 broker_uuid uuid references public.broker_accounts(id),
 currency_code text not null,
 opening_balance numeric(20,4) not null default 0,
 system_closing numeric(20,4) not null default 0,
 counted_closing numeric(20,4) not null,
 difference numeric(20,4) not null,
 note text not null default '',
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint daily_cash_closings_scope_check check (
  (scope_type='center' and broker_uuid is null) or
  (scope_type='broker' and broker_uuid is not null)
 )
);
create unique index if not exists daily_cash_closings_scope_unique
on public.daily_cash_closings(close_date,scope_type,coalesce(broker_uuid,'00000000-0000-0000-0000-000000000000'::uuid),currency_code);
alter table public.daily_cash_closings enable row level security;
grant select,insert,update on public.daily_cash_closings to authenticated;
drop policy if exists "admins manage daily cash closings" on public.daily_cash_closings;
create policy "admins manage daily cash closings" on public.daily_cash_closings
for all to authenticated using ((select public.is_active_admin()))
with check ((select public.is_active_admin()));
drop policy if exists "employees read assigned broker daily closings" on public.daily_cash_closings;
create policy "employees read assigned broker daily closings" on public.daily_cash_closings
for select to authenticated using (
 scope_type='broker' and broker_uuid=(select private.current_active_employee_broker_uuid())
 and (select private.current_user_can_access_source('balance'))
 and exists(select 1 from public.user_devices d where d.user_id=(select auth.uid()) and d.status='approved')
);
drop policy if exists "employees create assigned broker daily closings" on public.daily_cash_closings;
create policy "employees create assigned broker daily closings" on public.daily_cash_closings
for insert to authenticated with check (
 scope_type='broker' and broker_uuid=(select private.current_active_employee_broker_uuid())
 and created_by=(select auth.uid()) and (select private.current_user_can_access_source('balance'))
 and exists(select 1 from public.user_devices d where d.user_id=(select auth.uid()) and d.status='approved')
);
drop policy if exists "employees update assigned broker daily closings" on public.daily_cash_closings;
create policy "employees update assigned broker daily closings" on public.daily_cash_closings
for update to authenticated using (
 scope_type='broker' and broker_uuid=(select private.current_active_employee_broker_uuid())
 and (select private.current_user_can_access_source('balance'))
 and exists(select 1 from public.user_devices d where d.user_id=(select auth.uid()) and d.status='approved')
) with check (
 scope_type='broker' and broker_uuid=(select private.current_active_employee_broker_uuid())
 and created_by=(select auth.uid()) and (select private.current_user_can_access_source('balance'))
 and exists(select 1 from public.user_devices d where d.user_id=(select auth.uid()) and d.status='approved')
);
create index if not exists idx_daily_cash_closings_date on public.daily_cash_closings(close_date desc);
create index if not exists idx_daily_cash_closings_broker on public.daily_cash_closings(broker_uuid,close_date desc);