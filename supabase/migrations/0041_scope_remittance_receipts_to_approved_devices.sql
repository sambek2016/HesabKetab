drop policy if exists "authorized users read remittance receipts" on storage.objects;
create policy "authorized users read remittance receipts"
on storage.objects for select to authenticated
using (
 bucket_id='remittance-receipts'
 and (
  public.is_active_admin()
  or exists (
   select 1
   from public.financial_records f
   join public.user_profiles p on p.user_id=(select auth.uid())
   join public.user_devices d on d.user_id=p.user_id and d.status='approved'
   where f.id::text=(storage.foldername(name))[2]
     and f.source_table='remittances'
     and f.deleted_at is null
     and p.role='employee'
     and p.active=true
     and (select private.current_user_can_access_source('remittances'))
     and (
       f.broker_uuid=p.assigned_broker_uuid
       or f.created_by=(select auth.uid())
       or f.payload->>'created_by_user_id'=(select auth.uid())::text
     )
  )
 )
);

drop policy if exists "authorized users upload remittance receipts" on storage.objects;
create policy "authorized users upload remittance receipts"
on storage.objects for insert to authenticated
with check (
 bucket_id='remittance-receipts'
 and (
  public.is_active_admin()
  or exists (
   select 1
   from public.financial_records f
   join public.user_profiles p on p.user_id=(select auth.uid())
   join public.user_devices d on d.user_id=p.user_id and d.status='approved'
   where f.id::text=(storage.foldername(name))[2]
     and f.source_table='remittances'
     and f.deleted_at is null
     and p.role='employee'
     and p.active=true
     and (select private.current_user_can_access_source('remittances'))
     and (
       f.broker_uuid=p.assigned_broker_uuid
       or f.created_by=(select auth.uid())
       or f.payload->>'created_by_user_id'=(select auth.uid())::text
     )
  )
 )
);

