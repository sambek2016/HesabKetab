drop policy if exists "employees read assigned broker source aliases" on public.broker_account_sources;
create policy "employees read assigned broker source aliases"
on public.broker_account_sources
for select
to authenticated
using (
  exists (
    select 1
    from public.user_profiles p
    join public.user_devices d on d.user_id = p.user_id
    where p.user_id = (select auth.uid())
      and p.role = 'employee'
      and p.active = true
      and p.assigned_broker_uuid = broker_account_sources.broker_uuid
      and d.status = 'approved'
  )
  and (
    (select private.current_user_can_access_source('brokers'))
    or (select private.current_user_can_access_source('remittances'))
  )
);
