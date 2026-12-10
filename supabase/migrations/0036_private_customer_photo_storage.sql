insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('customer-photos','customer-photos',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "customer photos readable by authorized users" on storage.objects;
create policy "customer photos readable by authorized users"
on storage.objects for select to authenticated
using (
 bucket_id='customer-photos'
 and (
  public.is_active_admin()
  or (
   (select private.current_user_can_access_source('customers'))
   and exists (
    select 1
    from public.financial_records f
    join public.user_profiles p on p.user_id=(select auth.uid())
    where f.source_table='customers'
      and f.local_id=(storage.foldername(name))[2]
      and f.deleted_at is null
      and (f.broker_uuid is null or f.broker_uuid=p.assigned_broker_uuid)
   )
  )
 )
);

drop policy if exists "admins and customer owners upload customer photos" on storage.objects;
create policy "admins and customer owners upload customer photos"
on storage.objects for insert to authenticated
with check (
 bucket_id='customer-photos'
 and (
  public.is_active_admin()
  or (
   (select private.current_user_can_access_source('customers'))
   and exists (
    select 1
    from public.financial_records f
    join public.user_profiles p on p.user_id=(select auth.uid())
    where f.source_table='customers'
      and f.local_id=(storage.foldername(name))[2]
      and f.deleted_at is null
      and f.payload->>'owner_user_id'=(select auth.uid())::text
      and f.broker_uuid=p.assigned_broker_uuid
   )
  )
 )
);

drop policy if exists "admins and customer owners update customer photos" on storage.objects;
create policy "admins and customer owners update customer photos"
on storage.objects for update to authenticated
using (
 bucket_id='customer-photos'
 and (
  public.is_active_admin()
  or (
   (select private.current_user_can_access_source('customers'))
   and exists (
    select 1
    from public.financial_records f
    join public.user_profiles p on p.user_id=(select auth.uid())
    where f.source_table='customers'
      and f.local_id=(storage.foldername(name))[2]
      and f.deleted_at is null
      and f.payload->>'owner_user_id'=(select auth.uid())::text
      and f.broker_uuid=p.assigned_broker_uuid
   )
  )
 )
)
with check (
 bucket_id='customer-photos'
 and (
  public.is_active_admin()
  or (
   (select private.current_user_can_access_source('customers'))
   and exists (
    select 1
    from public.financial_records f
    join public.user_profiles p on p.user_id=(select auth.uid())
    where f.source_table='customers'
      and f.local_id=(storage.foldername(name))[2]
      and f.deleted_at is null
      and f.payload->>'owner_user_id'=(select auth.uid())::text
      and f.broker_uuid=p.assigned_broker_uuid
   )
  )
 )
);