drop function if exists public.get_pending_balance_remittances();

create function public.get_pending_balance_remittances()
returns table(
  remittance_id bigint,
  tracking_number text,
  date text,
  direction text,
  amount numeric,
  currency_code text,
  sender_name text,
  receiver_name text,
  payer_party_name text,
  forwarded_broker_uuid uuid,
  broker_uuid uuid,
  broker_id bigint,
  forwarded_broker_id bigint
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_allowed_modules text[];
  v_assigned_broker_uuid uuid;
begin
  if v_user is null then
    raise exception 'برای دریافت حواله‌های پرداخت‌نشده باید وارد حساب شوید';
  end if;

  select p.role, p.allowed_modules, p.assigned_broker_uuid
    into v_role, v_allowed_modules, v_assigned_broker_uuid
  from public.user_profiles p
  where p.user_id = v_user
    and p.active = true;

  if v_role = 'admin' then
    null;
  elsif v_role = 'employee'
    and coalesce(v_allowed_modules, array[]::text[]) @> array['balance']::text[]
    and v_assigned_broker_uuid is not null
    and exists (
      select 1 from public.user_devices d
      where d.user_id = v_user and d.status = 'approved'
    )
  then
    null;
  else
    raise exception 'اجازه مشاهده حواله‌های پرداخت‌نشده را ندارید';
  end if;

  return query
  select
    (fr.payload->>'id')::bigint,
    coalesce(fr.payload->>'tracking_number', fr.payload->>'id'),
    fr.payload->>'date',
    fr.payload->>'direction',
    case when coalesce(nullif(fr.payload->>'amount','')::numeric, 0) > 0
      then coalesce(nullif(fr.payload->>'amount','')::numeric, 0)
      else coalesce(nullif(fr.payload->>'payment_amount','')::numeric, 0) end,
    case when coalesce(nullif(fr.payload->>'amount','')::numeric, 0) > 0
      then fr.payload->>'currency_code' else fr.payload->>'payment_currency_code' end,
    fr.payload->>'sender_name',
    fr.payload->>'receiver_name',
    fr.payload->>'payer_party_name',
    coalesce(
      case when fr.payload->>'forwarded_broker_uuid' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then (fr.payload->>'forwarded_broker_uuid')::uuid end,
      forwarded_alias.broker_uuid
    ),
    coalesce(fr.broker_uuid, original_alias.broker_uuid),
    coalesce(nullif(fr.payload->>'broker_id','')::bigint, 0),
    coalesce(nullif(fr.payload->>'forwarded_broker_id','')::bigint, 0)
  from public.financial_records fr
  left join lateral (
    select bas.broker_uuid
    from public.broker_account_sources bas
    where bas.source_device_id = coalesce(fr.payload #>> '{_sync_refs,broker_id,origin_device_id}', fr.origin_device_id::text)
      and bas.source_local_id = coalesce(fr.payload #>> '{_sync_refs,broker_id,local_id}', fr.payload->>'broker_id')
    order by bas.created_at desc limit 1
  ) original_alias on true
  left join lateral (
    select bas.broker_uuid
    from public.broker_account_sources bas
    where bas.source_device_id = coalesce(fr.payload #>> '{_sync_refs,forwarded_broker_id,origin_device_id}', fr.origin_device_id::text)
      and bas.source_local_id = coalesce(fr.payload #>> '{_sync_refs,forwarded_broker_id,local_id}', fr.payload->>'forwarded_broker_id')
    order by bas.created_at desc limit 1
  ) forwarded_alias on true
  where fr.deleted_at is null
    and fr.source_table = 'remittances'
    and fr.payload->>'status' = 'PENDING'
    and fr.payload->>'direction' = 'INCOMING'
    and (
      (
        v_role = 'admin'
        and fr.broker_uuid is null
        and coalesce(nullif(fr.payload->>'broker_id','')::bigint, 0) = 0
        and coalesce(nullif(fr.payload->>'forwarded_broker_id','')::bigint, 0) = 0
        and nullif(fr.payload->>'forwarded_broker_uuid','') is null
      )
      or
      (
        v_role = 'employee'
        and coalesce(
          case when fr.payload->>'forwarded_broker_uuid' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then (fr.payload->>'forwarded_broker_uuid')::uuid end,
          forwarded_alias.broker_uuid,
          fr.broker_uuid,
          original_alias.broker_uuid
        ) = v_assigned_broker_uuid
      )
    )
  order by fr.payload->>'date' desc, (fr.payload->>'id')::bigint desc;
end;
$function$;

revoke all on function public.get_pending_balance_remittances() from public;
revoke all on function public.get_pending_balance_remittances() from anon;
grant execute on function public.get_pending_balance_remittances() to authenticated;
