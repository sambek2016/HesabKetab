create or replace function private.can_access_remittance_media(p_remittance_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.financial_records f
    where f.id::text = p_remittance_id
      and f.source_table = 'remittances'
      and f.deleted_at is null
      and (
        exists (
          select 1
          from public.user_profiles admin_profile
          where admin_profile.user_id = (select auth.uid())
            and admin_profile.role = 'admin'
            and admin_profile.active = true
        )
        or exists (
          select 1
          from public.user_profiles p
          join public.user_devices d
            on d.user_id = p.user_id
           and d.status = 'approved'
          where p.user_id = (select auth.uid())
            and p.role = 'employee'
            and p.active = true
            and p.assigned_broker_uuid is not null
            and p.allowed_modules && array['remittances','reports','balance','reportCenter']::text[]
            and (
              f.created_by = (select auth.uid())
              or f.payload ->> 'created_by_user_id' = (select auth.uid())::text
              or f.broker_uuid = p.assigned_broker_uuid
              or f.payload ->> 'forwarded_broker_uuid' = p.assigned_broker_uuid::text
              or exists (
                select 1
                from public.broker_account_sources bas
                where bas.broker_uuid = p.assigned_broker_uuid
                  and (
                    (
                      bas.source_device_id = f.payload #>> '{_sync_refs,broker_id,origin_device_id}'
                      and bas.source_local_id = f.payload #>> '{_sync_refs,broker_id,local_id}'
                    )
                    or (
                      bas.source_device_id = f.payload #>> '{_sync_refs,forwarded_broker_id,origin_device_id}'
                      and bas.source_local_id = f.payload #>> '{_sync_refs,forwarded_broker_id,local_id}'
                    )
                  )
              )
            )
        )
      )
  );
$function$;

revoke all on function private.can_access_remittance_media(text) from public;
revoke all on function private.can_access_remittance_media(text) from anon;
grant execute on function private.can_access_remittance_media(text) to authenticated;

drop policy if exists "authorized users upload remittance receipts" on storage.objects;
create policy "authorized users upload remittance receipts"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'remittance-receipts'
  and private.can_access_remittance_media((storage.foldername(name))[2])
);

drop policy if exists "authorized users read remittance receipts" on storage.objects;
create policy "authorized users read remittance receipts"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'remittance-receipts'
  and private.can_access_remittance_media((storage.foldername(name))[2])
);
