-- Allow employees with the brokers module enabled to read active broker directory names.
-- Financial ledgers and broker balances remain restricted to the employee's assigned broker.
drop policy if exists "employees read all active broker accounts" on public.broker_accounts;
create policy "employees read all active broker accounts"
on public.broker_accounts
for select
to authenticated
using (
  active = true
  and exists (
    select 1
    from public.user_profiles p
    join public.user_devices d on d.user_id = p.user_id
    where p.user_id = (select auth.uid())
      and p.role = 'employee'
      and p.active = true
      and d.status = 'approved'
  )
  and (select private.current_user_can_access_source('brokers'))
);
