-- Center-originated outgoing remittances increase center cash as soon as they are registered.
-- Customer-originated remittances do not increase center cash; cancelled rows are excluded.
CREATE OR REPLACE FUNCTION public.get_center_cash_balance()
 RETURNS TABLE(currency_code text, amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not exists (
    select 1
    from public.user_profiles p
    where p.user_id = v_user
      and p.active = true
      and (p.role = 'admin' or ('balance' = any(p.allowed_modules)))
  ) then
    raise exception 'اجازه مشاهده بیلانس مرکز را ندارید';
  end if;

  return query
  with currencies(code) as (
    select unnest(array['AFN','USD','PKR','IRR','SAR','TRY']::text[])
  ),
  records as (
    select source_table, broker_uuid, origin_device_id, payload
    from public.financial_records
    where deleted_at is null
      and source_table in ('payments','exchange_transactions','broker_exchange_ledger','remittances','expenses')
  )
  select
    c.code,
    coalesce((
      select sum(
        case when r.payload->>'type' = 'RECEIVE'
          then coalesce(nullif(r.payload->>'amount','')::numeric,0)
          else -coalesce(nullif(r.payload->>'amount','')::numeric,0)
        end
      )
      from records r
      where r.source_table = 'payments'
        and r.broker_uuid is null
        and coalesce(nullif(r.payload->>'broker_id','')::numeric,0) <= 0
        and r.payload->>'currency_code' = c.code
    ),0)
    + coalesce((
      select sum(
        case when r.payload->>'currency_code' = c.code
          then case when r.payload->>'direction' = 'BUY'
            then coalesce(nullif(r.payload->>'foreign_amount','')::numeric,0)
            else -coalesce(nullif(r.payload->>'foreign_amount','')::numeric,0)
          end
          else 0
        end
        + case when coalesce(r.payload->>'counter_currency_code','AFN') = c.code
          then case when r.payload->>'direction' = 'BUY'
            then -coalesce(nullif(r.payload->>'afn_amount','')::numeric,0)
            else coalesce(nullif(r.payload->>'afn_amount','')::numeric,0)
          end
          else 0
        end
      )
      from records r
      where r.source_table = 'exchange_transactions'
        and r.broker_uuid is null
        and (r.payload->>'currency_code' = c.code
          or coalesce(r.payload->>'counter_currency_code','AFN') = c.code)
        and not exists (
          select 1 from records l
          where l.source_table = 'broker_exchange_ledger'
            and l.payload->>'exchange_transaction_id' = r.payload->>'id'
            and coalesce(l.payload#>>'{_sync_refs,exchange_transaction_id,origin_device_id}',l.origin_device_id::text) = r.origin_device_id::text
        )
    ),0)
    + coalesce((
      select sum(
        case
          when coalesce(nullif(r.payload->>'amount','')::numeric,0) > 0
            then coalesce(nullif(r.payload->>'amount','')::numeric,0)
          else coalesce(nullif(r.payload->>'payment_amount','')::numeric,0)
        end
      )
      from records r
      where r.source_table = 'remittances'
        and r.payload->>'status' in ('PENDING','PAID')
        and r.payload->>'direction' = 'OUTGOING'
        and coalesce(nullif(r.payload->>'sender_customer_id','')::numeric,0) <= 0
        and coalesce(r.payload->>'sender_party_type','CENTER') = 'CENTER'
        and (
          (coalesce(nullif(r.payload->>'amount','')::numeric,0) > 0
            and r.payload->>'currency_code' = c.code)
          or
          (coalesce(nullif(r.payload->>'amount','')::numeric,0) <= 0
            and r.payload->>'payment_currency_code' = c.code)
        )
    ),0)
    + coalesce((
      select -sum(coalesce(nullif(r.payload->>'payment_amount','')::numeric,0))
      from records r
      where r.source_table = 'remittances'
        and r.payload->>'status' = 'PAID'
        and r.payload->>'direction' = 'INCOMING'
        -- A forwarded incoming payout is physically paid by the forwarded broker;
        -- get_broker_physical_cash_balances() already deducts it from that broker.
        and coalesce(nullif(r.payload->>'forwarded_broker_uuid',''),'') = ''
        and r.payload->>'payment_currency_code' = c.code
    ),0)
    + coalesce((
      select sum(coalesce(nullif(r.payload->>'fee','')::numeric,0))
      from records r
      where r.source_table = 'remittances'
        and r.payload->>'status' = 'PAID'
        and r.payload->>'fee_currency_code' = c.code
    ),0)
    - coalesce((
      select sum(coalesce(nullif(r.payload->>'amount','')::numeric,0))
      from records r
      where r.source_table = 'expenses'
        and r.broker_uuid is null
        and coalesce(r.payload->>'owner_user_id','') = ''
        and r.payload->>'currency_code' = c.code
    ),0)
    + coalesce((
      select sum(o.opening_balance)
      from public.daily_cash_openings o
      where o.scope_type = 'center'
        and o.broker_uuid is null
        and o.currency_code = c.code
    ),0) as amount
  from currencies c
  order by c.code;
end;
$function$
;
