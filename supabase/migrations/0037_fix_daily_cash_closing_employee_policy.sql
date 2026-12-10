-- Allow active employees with balance/report access to close only their assigned broker account.
drop policy if exists "employees read assigned broker daily closings" on public.daily_cash_closings;
create policy "employees read assigned broker daily closings" on public.daily_cash_closings
for select to authenticated using (
 scope_type='broker'
 and broker_uuid=(select private.current_active_employee_broker_uuid())
 and exists(select 1 from public.user_profiles p where p.user_id=(select auth.uid()) and p.role='employee' and p.active=true and p.allowed_modules && ARRAY['balance','reports','reportCenter']::text[])
 and exists(select 1 from public.user_devices d where d.user_id=(select auth.uid()) and d.status='approved')
);
drop policy if exists "employees create assigned broker daily closings" on public.daily_cash_closings;
create policy "employees create assigned broker daily closings" on public.daily_cash_closings
for insert to authenticated with check (
 scope_type='broker'
 and broker_uuid=(select private.current_active_employee_broker_uuid())
 and created_by=(select auth.uid())
 and exists(select 1 from public.user_profiles p where p.user_id=(select auth.uid()) and p.role='employee' and p.active=true and p.allowed_modules && ARRAY['balance','reports','reportCenter']::text[])
 and exists(select 1 from public.user_devices d where d.user_id=(select auth.uid()) and d.status='approved')
);
drop policy if exists "employees update assigned broker daily closings" on public.daily_cash_closings;
create policy "employees update assigned broker daily closings" on public.daily_cash_closings
for update to authenticated using (
 scope_type='broker'
 and broker_uuid=(select private.current_active_employee_broker_uuid())
 and exists(select 1 from public.user_profiles p where p.user_id=(select auth.uid()) and p.role='employee' and p.active=true and p.allowed_modules && ARRAY['balance','reports','reportCenter']::text[])
 and exists(select 1 from public.user_devices d where d.user_id=(select auth.uid()) and d.status='approved')
) with check (
 scope_type='broker'
 and broker_uuid=(select private.current_active_employee_broker_uuid())
 and created_by=(select auth.uid())
 and exists(select 1 from public.user_profiles p where p.user_id=(select auth.uid()) and p.role='employee' and p.active=true and p.allowed_modules && ARRAY['balance','reports','reportCenter']::text[])
 and exists(select 1 from public.user_devices d where d.user_id=(select auth.uid()) and d.status='approved')
);