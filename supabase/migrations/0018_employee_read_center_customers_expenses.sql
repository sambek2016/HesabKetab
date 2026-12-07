-- 0018: allow approved employees to read center-owned customers and expenses.
-- Center records have no owner_user_id; employees may view them but cannot
-- update them because the employee update policy and identity trigger require
-- the authenticated employee to own the record.

drop policy if exists "employees read center customers expenses" on public.financial_records;
create policy "employees read center customers expenses"
on public.financial_records for select to authenticated
using (
  deleted_at is null
  and source_table in ('customers', 'expenses')
  and coalesce(payload->>'owner_user_id', '') = ''
  and exists (
    select 1
    from public.user_profiles p
    join public.user_devices d on d.user_id = p.user_id
    where p.user_id = (select auth.uid())
      and p.role = 'employee'
      and p.active = true
      and d.status = 'approved'
  )
);
