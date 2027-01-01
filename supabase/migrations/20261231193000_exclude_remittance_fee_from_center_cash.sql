-- Remittance fees are receivables from brokers/customers, not physical center cash.
-- Keep fees in the responsible party ledger; do not add them to center cash.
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
      and source_table in ('payments','exchange_transactions','broker_exchange_ledger','broker_ledger','remittances','expenses')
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
        and r.payload->>'currency_code' = c.code
        and not (coalesce(nullif(r.payload->>'broker_id','')::numeric,0) > 0 and coalesce(r.payload->>'note','') like 'گردش نقدی مشتری %')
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
          and coalesce(nullif(r.payload->>'customer_id','')::numeric,0) <= 0
          and not exists (
            select 1 from records l
            where l.source_table = 'broker_exchange_ledger'
              and l.payload->>'exchange_transaction_id' = r.payload->>'id'
              and coalesce(l.payload#>>'{_sync_refs,exchange_transaction_id,origin_device_id}',l.origin_device_id::text) = r.origin_device_id::text
          )
          then case when r.payload->>'direction' = 'BUY'
            then -coalesce(nullif(r.payload->>'afn_amount','')::numeric,0)
            else coalesce(nullif(r.payload->>'afn_amount','')::numeric,0)
          end
          else 0
        end
      )
      from records r
      where r.source_table = 'exchange_transactions'
        and not exists (
          select 1 from records p
          where p.source_table = 'payments'
            and p.payload->>'currency_code' = r.payload->>'currency_code'
            and p.payload->>'type' = case when r.payload->>'direction'='BUY' then 'RECEIVE' else 'PAY' end
            and abs(coalesce(nullif(p.payload->>'amount','')::numeric,0)-coalesce(nullif(r.payload->>'foreign_amount','')::numeric,0)) < 0.000001
            and (p.payload->>'date')::date between (r.payload->>'date')::date - 1 and (r.payload->>'date')::date + 1
            and (
              (coalesce(nullif(r.payload->>'customer_id','')::numeric,0)>0
                and p.payload->>'customer_id'=r.payload->>'customer_id'
                and p.origin_device_id=r.origin_device_id)
              or (r.broker_uuid is not null and p.broker_uuid=r.broker_uuid)
              or (coalesce(nullif(r.payload->>'broker_id','')::numeric,0)>0
                and p.payload->>'broker_id'=r.payload->>'broker_id')
            )
        )
        and (r.payload->>'currency_code' = c.code
          or coalesce(r.payload->>'counter_currency_code','AFN') = c.code)
        and (
          r.broker_uuid is null
          or exists (
            select 1 from records l
            where l.source_table = 'broker_exchange_ledger'
              and l.payload->>'exchange_transaction_id' = r.payload->>'id'
              and coalesce(l.payload#>>'{_sync_refs,exchange_transaction_id,origin_device_id}',l.origin_device_id::text) = r.origin_device_id::text
          )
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
            and r.payload->>'currency_code' = c.code
        and r.broker_uuid is null
        and coalesce(nullif(r.payload->>'broker_id','')::numeric,0) <= 0)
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
        and r.payload->>'payment_currency_code' = c.code
        and not exists (
          select 1 from records l
          where l.source_table = 'broker_ledger'
            and l.payload->>'remittance_id' = r.payload->>'id'
            and l.origin_device_id::text = r.origin_device_id::text
            and coalesce(l.payload->>'description','') like 'حواله ارسالی به صراف%'
        )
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
REVOKE ALL ON FUNCTION public.get_center_cash_balance() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_center_cash_balance() TO authenticated;
