-- Include broker opening balances in server-side broker balance aggregates.
-- No financial transaction rows are modified.
-- Exclude non-final remittance ledger rows and restrict employee callers to their assigned broker.
CREATE OR REPLACE FUNCTION public.get_broker_cash_balances()
 RETURNS TABLE(broker_uuid uuid, currency_code text, amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_allowed_modules text[];
  v_assigned_broker uuid;
begin
  if v_user is null then
    raise exception 'برای دریافت بیلانس صراف‌ها باید وارد حساب شوید';
  end if;

  select p.role, p.allowed_modules, p.assigned_broker_uuid
    into v_role, v_allowed_modules, v_assigned_broker
  from public.user_profiles p
  where p.user_id = v_user and p.active = true;

  if v_role is null then
    raise exception 'حساب کاربری فعال نیست';
  end if;

  if v_role <> 'admin' and not (
    v_role = 'employee'
    and coalesce(v_allowed_modules, array[]::text[]) @> array['brokers']::text[]
    and v_assigned_broker is not null
    and exists (
      select 1 from public.user_devices d
      where d.user_id = v_user and d.status = 'approved'
    )
  ) then
    raise exception 'اجازه مشاهده بیلانس صراف‌ها را ندارید';
  end if;

  return query
  with records as (
    select fr.source_table, fr.broker_uuid, fr.origin_device_id, fr.payload
    from public.financial_records fr
    where fr.deleted_at is null
      and fr.source_table in ('broker_ledger','broker_exchange_ledger','broker_payment_ledger','remittances','payments')
  ),
  entries as (
    select r.broker_uuid, r.payload->>'currency_code' as currency_code,
           coalesce(nullif(r.payload->>'amount','')::numeric, 0) as amount
    from records r
    where r.source_table = 'broker_ledger' and r.broker_uuid is not null
      and coalesce(r.payload->>'currency_code','') <> ''
      -- A remittance-linked ledger row is counted only when its parent remittance
      -- can be matched by both local id and originating device. This prevents
      -- local-id collisions and orphaned sync rows from changing broker cash.
      and (
        coalesce(r.payload->>'remittance_id','') = ''
        or exists (
          select 1 from records linked_r
          where linked_r.source_table = 'remittances'
            and linked_r.payload->>'id' = r.payload->>'remittance_id'
            and linked_r.origin_device_id::text =
              coalesce(r.payload#>>'{_sync_refs,remittance_id,origin_device_id}', r.origin_device_id::text)
            and linked_r.payload->>'status' = 'PAID'
        )
      )
      and not exists (select 1 from records pending_r where pending_r.source_table='remittances' and pending_r.payload->>'status' IN ('PENDING','CANCELLED') and pending_r.payload->>'id'=r.payload->>'remittance_id' and coalesce(r.payload#>>'{_sync_refs,remittance_id,origin_device_id}',r.origin_device_id::text)=pending_r.origin_device_id::text)
    union all
    select r.broker_uuid, r.payload->>'currency_code',
           coalesce(nullif(r.payload->>'amount','')::numeric, 0)
    from records r
    where r.source_table = 'broker_exchange_ledger' and r.broker_uuid is not null
      and coalesce(r.payload->>'currency_code','') <> ''
    union all
    select r.broker_uuid, r.payload->>'currency_code',
           case when coalesce(p.payload->>'type', case when r.payload->>'description' like 'پرداخت پول%' then 'PAY' else 'RECEIVE' end) = 'PAY'
                then abs(coalesce(nullif(r.payload->>'amount','')::numeric, 0))
                else -abs(coalesce(nullif(r.payload->>'amount','')::numeric, 0)) end
    from records r
    left join records p
      on p.source_table = 'payments'
     and p.payload->>'id' = r.payload->>'payment_id'
     and p.origin_device_id::text = coalesce(r.payload#>>'{_sync_refs,payment_id,origin_device_id}', r.origin_device_id::text)
    where r.source_table = 'broker_payment_ledger' and r.broker_uuid is not null
      and coalesce(r.payload->>'currency_code','') <> ''
    union all
    select coalesce(nullif(r.payload->>'forwarded_broker_uuid','')::uuid,r.broker_uuid),
           case when coalesce(nullif(r.payload->>'amount','')::numeric, 0) > 0
                then r.payload->>'currency_code' else r.payload->>'payment_currency_code' end,
           case when r.payload->>'direction' = 'OUTGOING'
                then -case when coalesce(nullif(r.payload->>'amount','')::numeric, 0) > 0
                           then coalesce(nullif(r.payload->>'amount','')::numeric, 0)
                           else coalesce(nullif(r.payload->>'payment_amount','')::numeric, 0) end
                else case when coalesce(nullif(r.payload->>'amount','')::numeric, 0) > 0
                          then coalesce(nullif(r.payload->>'amount','')::numeric, 0)
                          else coalesce(nullif(r.payload->>'payment_amount','')::numeric, 0) end end
    from records r
    where r.source_table = 'remittances' and coalesce(nullif(r.payload->>'forwarded_broker_uuid','')::uuid,r.broker_uuid) is not null
      and coalesce(r.payload->>'status','') = 'PAID'
      and coalesce(nullif(r.payload->>'broker_id','')::numeric, 0) > 0
      and (
        (r.payload->>'direction' = 'OUTGOING' and r.payload->>'payer_party_type' = 'BROKER')
        or
        (r.payload->>'direction' = 'INCOMING' and r.payload->>'sender_party_type' = 'BROKER')
      )
      and not exists (
        select 1 from records l
        where l.source_table = 'broker_ledger' and l.broker_uuid = coalesce(nullif(r.payload->>'forwarded_broker_uuid','')::uuid,r.broker_uuid)
          and l.payload->>'remittance_id' = r.payload->>'id'
          and coalesce(l.payload#>>'{_sync_refs,remittance_id,origin_device_id}', l.origin_device_id::text) = r.origin_device_id::text
      )
    union all
    select r.broker_uuid, r.payload->>'currency_code',
           case when r.payload->>'type' = 'RECEIVE'
                then -coalesce(nullif(r.payload->>'amount','')::numeric, 0)
                else coalesce(nullif(r.payload->>'amount','')::numeric, 0) end
    from records r
    where r.source_table = 'payments' and r.broker_uuid is not null
      and coalesce(nullif(r.payload->>'broker_id','')::numeric, 0) > 0
      and coalesce(r.payload->>'currency_code','') <> ''
      and not exists (
        select 1 from records l
        where l.source_table = 'broker_payment_ledger' and l.broker_uuid = r.broker_uuid
          and l.payload->>'payment_id' = r.payload->>'id'
          and coalesce(l.payload#>>'{_sync_refs,payment_id,origin_device_id}', l.origin_device_id::text) = r.origin_device_id::text
      )
    union all
    select o.broker_uuid, o.currency_code, o.opening_balance
    from public.daily_cash_openings o
    where o.scope_type = 'broker' and o.broker_uuid is not null
  )
  select e.broker_uuid, e.currency_code, sum(e.amount)
  from entries e
  where coalesce(e.currency_code,'') <> ''
    and (v_role = 'admin' or e.broker_uuid = v_assigned_broker)
  group by e.broker_uuid, e.currency_code
  order by e.broker_uuid, e.currency_code;
end;
$function$
;

revoke all on function public.get_broker_cash_balances() from public;
revoke all on function public.get_broker_cash_balances() from anon;
grant execute on function public.get_broker_cash_balances() to authenticated;
