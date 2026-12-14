create table if not exists public.daily_cash_openings (
 id uuid primary key default gen_random_uuid(),
 scope_type text not null check (scope_type in ('center','broker')),
 broker_uuid uuid references public.broker_accounts(id),
 currency_code text not null,
 opening_balance numeric(20,4) not null,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 constraint daily_cash_openings_scope_check check (
  (scope_type='center' and broker_uuid is null) or
  (scope_type='broker' and broker_uuid is not null)
 )
);
create unique index if not exists daily_cash_openings_scope_unique
on public.daily_cash_openings(scope_type,coalesce(broker_uuid,'00000000-0000-0000-0000-000000000000'::uuid),currency_code);
alter table public.daily_cash_openings enable row level security;
grant select,insert on public.daily_cash_openings to authenticated;
drop policy if exists "admins manage daily cash openings" on public.daily_cash_openings;
create policy "admins manage daily cash openings" on public.daily_cash_openings
for all to authenticated using ((select public.is_active_admin()))
with check ((select public.is_active_admin()));
drop policy if exists "employees read assigned broker daily cash openings" on public.daily_cash_openings;
create policy "employees read assigned broker daily cash openings" on public.daily_cash_openings
for select to authenticated using (
 scope_type='broker' and broker_uuid=(select private.current_active_employee_broker_uuid())
 and (select private.current_user_can_access_source('balance'))
 and exists(select 1 from public.user_devices d where d.user_id=(select auth.uid()) and d.status='approved')
);
drop policy if exists "employees create assigned broker daily cash openings" on public.daily_cash_openings;
create policy "employees create assigned broker daily cash openings" on public.daily_cash_openings
for insert to authenticated with check (
 scope_type='broker' and broker_uuid=(select private.current_active_employee_broker_uuid())
 and created_by=(select auth.uid()) and (select private.current_user_can_access_source('balance'))
 and exists(select 1 from public.user_devices d where d.user_id=(select auth.uid()) and d.status='approved')
);
insert into public.daily_cash_openings(scope_type,broker_uuid,currency_code,opening_balance,created_by,created_at)
select distinct on (scope_type,coalesce(broker_uuid,'00000000-0000-0000-0000-000000000000'::uuid),currency_code)
 scope_type,broker_uuid,currency_code,opening_balance,created_by,created_at
from public.daily_cash_closings
order by scope_type,coalesce(broker_uuid,'00000000-0000-0000-0000-000000000000'::uuid),currency_code,close_date asc
on conflict do nothing;