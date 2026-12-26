create or replace function private.admin_delete_paid_remittance_impl(p_record_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_parent public.financial_records%rowtype;
  v_child record;
  v_child_ids uuid[] := array[]::uuid[];
  v_storage_paths text[] := array[]::text[];
  v_now timestamptz := clock_timestamp();
  v_tracking text;
begin
  if v_actor is null then raise exception 'AUTH_REQUIRED'; end if;
  if not exists (select 1 from public.user_profiles p where p.user_id=v_actor and p.role='admin' and p.active=true) then raise exception 'ADMIN_ONLY'; end if;
  select * into v_parent from public.financial_records where id=p_record_id and source_table='remittances' for update;
  if not found then raise exception 'REMITTANCE_NOT_FOUND'; end if;
  if v_parent.deleted_at is not null then
    return jsonb_build_object('deleted',true,'already_deleted',true,'record_id',v_parent.id,'child_count',0,'storage_paths','[]'::jsonb);
  end if;
  if upper(coalesce(v_parent.payload->>'status','')) <> 'PAID' then raise exception 'ONLY_PAID_REMITTANCES_CAN_BE_DELETED'; end if;

  v_tracking := nullif(btrim(v_parent.payload->>'tracking_number'),'');
  v_storage_paths := array(
    select distinct media.path
    from (
      select o.name as path
      from storage.objects o
      where o.bucket_id='remittance-receipts'
        and (o.name like 'receipts/'||p_record_id::text||'/%' or o.name like 'receiver-ids/'||p_record_id::text||'/%')
      union
      select x.path
      from unnest(array[nullif(v_parent.payload->>'image_path',''),nullif(v_parent.payload->>'receiver_id_image_path','')]) as x(path)
      where x.path like 'receipts/%' or x.path like 'receiver-ids/%'
    ) media
  );

  for v_child in
    select fr.id,fr.source_table,fr.local_id,fr.broker_uuid
    from public.financial_records fr
    where fr.source_table in ('customer_ledger','broker_ledger') and fr.deleted_at is null
      and (
        (fr.payload #>> '{_sync_refs,remittance_id,source_table}'='remittances'
         and fr.payload #>> '{_sync_refs,remittance_id,origin_device_id}'=v_parent.origin_device_id::text
         and fr.payload #>> '{_sync_refs,remittance_id,local_id}'=v_parent.local_id)
        or (fr.origin_device_id=v_parent.origin_device_id and fr.payload->>'remittance_id'=v_parent.local_id)
      )
    for update
  loop
    update public.financial_records set payload=jsonb_build_object('id',v_child.local_id),deleted_at=v_now,updated_by=v_actor where id=v_child.id;
    v_child_ids := array_append(v_child_ids,v_child.id);
    delete from public.activity_logs a
    where a.source_table=v_child.source_table and a.local_id=v_child.local_id
      and a.broker_uuid is not distinct from v_child.broker_uuid
      and (
        (coalesce(a.record_payload #>> '{_sync_refs,remittance_id,origin_device_id}',a.old_payload #>> '{_sync_refs,remittance_id,origin_device_id}',a.new_payload #>> '{_sync_refs,remittance_id,origin_device_id}')=v_parent.origin_device_id::text
         and coalesce(a.record_payload #>> '{_sync_refs,remittance_id,local_id}',a.old_payload #>> '{_sync_refs,remittance_id,local_id}',a.new_payload #>> '{_sync_refs,remittance_id,local_id}')=v_parent.local_id)
        or coalesce(a.record_payload->>'remittance_id',a.old_payload->>'remittance_id',a.new_payload->>'remittance_id')=v_parent.local_id
      );
  end loop;

  update public.financial_records
    set payload=jsonb_build_object('id',v_parent.local_id,'status',upper(coalesce(v_parent.payload->>'status','PAID'))),deleted_at=v_now,updated_by=v_actor
  where id=v_parent.id;

  delete from public.activity_logs a
  where a.source_table='remittances' and a.local_id=v_parent.local_id
    and a.broker_uuid is not distinct from v_parent.broker_uuid
    and (
      (v_tracking is not null and coalesce(a.record_payload->>'tracking_number',a.old_payload->>'tracking_number',a.new_payload->>'tracking_number')=v_tracking)
      or (v_tracking is null and coalesce(a.record_payload->>'id',a.old_payload->>'id',a.new_payload->>'id')=v_parent.local_id)
    );
  delete from public.remittance_push_outbox where source_record_id=v_parent.id or source_record_id=any(v_child_ids);

  return jsonb_build_object('deleted',true,'already_deleted',false,'record_id',v_parent.id,'child_count',coalesce(array_length(v_child_ids,1),0),'storage_paths',to_jsonb(v_storage_paths));
end;
$function$;

revoke all on function private.admin_delete_paid_remittance_impl(uuid) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.admin_delete_paid_remittance_impl(uuid) to authenticated;

create or replace function public.admin_delete_paid_remittance(p_record_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $function$
  select private.admin_delete_paid_remittance_impl(p_record_id);
$function$;
revoke all on function public.admin_delete_paid_remittance(uuid) from public,anon;
grant execute on function public.admin_delete_paid_remittance(uuid) to authenticated;