-- Correct employee opening-balance policies: current_user_can_access_source('balance')
-- is not a supported source key. Keep access limited to active employees with
-- balance/report permission, an approved device, and their assigned broker.
drop policy if exists "employees read assigned broker daily cash openings" on public.daily_cash_openings;
create policy "employees read assigned broker daily cash openings"
on public.daily_cash_openings
for select
to authenticated
using (
  scope_type = 'broker'
  and broker_uuid = (select private.current_active_employee_broker_uuid())
  and exists (
    select 1
    from public.user_profiles p
    where p.user_id = (select auth.uid())
      and p.role = 'employee'
      and p.active = true
      and p.allowed_modules && ARRAY['balance','reports','reportCenter']::text[]
  )
  and exists (
    select 1
    from public.user_devices d
    where d.user_id = (select auth.uid())
      and d.status = 'approved'
  )
);

drop policy if exists "employees create assigned broker daily cash openings" on public.daily_cash_openings;
create policy "employees create assigned broker daily cash openings"
on public.daily_cash_openings
for insert
to authenticated
with check (
  scope_type = 'broker'
  and broker_uuid = (select private.current_active_employee_broker_uuid())
  and created_by = (select auth.uid())
  and exists (
    select 1
    from public.user_profiles p
    where p.user_id = (select auth.uid())
      and p.role = 'employee'
      and p.active = true
      and p.allowed_modules && ARRAY['balance','reports','reportCenter']::text[]
  )
  and exists (
    select 1
    from public.user_devices d
    where d.user_id = (select auth.uid())
      and d.status = 'approved'
  )
);
