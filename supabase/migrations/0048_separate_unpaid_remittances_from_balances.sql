create or replace function public.get_center_cash_balance()
returns table(currency_code text, amount numeric)
language plpgsql security definer set search_path=public
as $function$
declare v_user uuid:=auth.uid();
begin
 if v_user is null or not exists (select 1 from public.user_profiles p where p.user_id=v_user and p.active=true and (p.role='admin' or ('balance'=any(p.allowed_modules)))) then
  raise exception 'اجازه مشاهده بیلانس مرکز را ندارید';
 end if;
 return query
 with currencies(code) as (select unnest(array['AFN','USD','PKR','IRR','SAR','TRY']::text[])),
 records as (select source_table,payload from public.financial_records where deleted_at is null and source_table in ('payments','exchange_transactions','remittances','expenses'))
 select c.code,
 coalesce((select sum(case when r.payload->>'type'='RECEIVE' then coalesce(nullif(r.payload->>'amount','')::numeric,0) else -coalesce(nullif(r.payload->>'amount','')::numeric,0) end) from records r where r.source_table='payments' and r.payload->>'currency_code'=c.code),0)
 +coalesce((select sum(case when r.payload->>'currency_code'=c.code then case when r.payload->>'direction'='BUY' then coalesce(nullif(r.payload->>'foreign_amount','')::numeric,0) else -coalesce(nullif(r.payload->>'foreign_amount','')::numeric,0) end else 0 end + case when coalesce(r.payload->>'counter_currency_code','AFN')=c.code then case when r.payload->>'direction'='BUY' then -coalesce(nullif(r.payload->>'afn_amount','')::numeric,0) else coalesce(nullif(r.payload->>'afn_amount','')::numeric,0) end else 0 end) from records r where r.source_table='exchange_transactions' and (r.payload->>'currency_code'=c.code or coalesce(r.payload->>'counter_currency_code','AFN')=c.code)),0)
 +coalesce((select sum(case when coalesce(nullif(r.payload->>'amount','')::numeric,0)>0 then coalesce(nullif(r.payload->>'amount','')::numeric,0) else coalesce(nullif(r.payload->>'payment_amount','')::numeric,0) end) from records r where r.source_table='remittances' and r.payload->>'status'='PAID' and r.payload->>'direction'='OUTGOING' and coalesce(nullif(r.payload->>'sender_customer_id','')::numeric,0)<=0 and ((coalesce(nullif(r.payload->>'amount','')::numeric,0)>0 and r.payload->>'currency_code'=c.code) or (coalesce(nullif(r.payload->>'amount','')::numeric,0)<=0 and r.payload->>'payment_currency_code'=c.code))),0)
 +coalesce((select -sum(coalesce(nullif(r.payload->>'payment_amount','')::numeric,0)) from records r where r.source_table='remittances' and r.payload->>'status'='PAID' and r.payload->>'direction'='INCOMING' and r.payload->>'payment_currency_code'=c.code),0)
 +coalesce((select sum(coalesce(nullif(r.payload->>'fee','')::numeric,0)) from records r where r.source_table='remittances' and r.payload->>'status'='PAID' and r.payload->>'fee_currency_code'=c.code),0)
 -coalesce((select sum(coalesce(nullif(r.payload->>'amount','')::numeric,0)) from records r where r.source_table='expenses' and r.payload->>'currency_code'=c.code),0)
 +coalesce((select sum(o.opening_balance) from public.daily_cash_openings o where o.scope_type='center' and o.broker_uuid is null and o.currency_code=c.code),0) amount
 from currencies c order by c.code;
end;
$function$;
revoke all on function public.get_center_cash_balance() from public;
revoke all on function public.get_center_cash_balance() from anon;
grant execute on function public.get_center_cash_balance() to authenticated;

create or replace function public.get_broker_cash_balances()
returns table(broker_uuid uuid, currency_code text, amount numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_role text;
  v_allowed_modules text[];
begin
  if v_user is null then
    raise exception 'برای دریافت بیلانس صراف‌ها باید وارد حساب شوید';
  end if;

  select p.role, p.allowed_modules
    into v_role, v_allowed_modules
  from public.user_profiles p
  where p.user_id = v_user and p.active = true;

  if v_role is null then
    raise exception 'حساب کاربری فعال نیست';
  end if;

  if v_role <> 'admin' and not (
    v_role = 'employee'
    and coalesce(v_allowed_modules, array[]::text[]) @> array['brokers']::text[]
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
      and not exists (select 1 from records pending_r where pending_r.source_table='remittances' and pending_r.payload->>'status'='PENDING' and pending_r.payload->>'id'=r.payload->>'remittance_id' and coalesce(r.payload#>>'{_sync_refs,remittance_id,origin_device_id}',r.origin_device_id::text)=pending_r.origin_device_id::text)
    union all
    select r.broker_uuid, r.payload->>'currency_code',
           coalesce(nullif(r.payload->>'amount','')::numeric, 0)
    from records r
    where r.source_table = 'broker_exchange_ledger' and r.broker_uuid is not null
      and coalesce(r.payload->>'currency_code','') <> ''
    union all
    select r.broker_uuid, r.payload->>'currency_code',
           coalesce(nullif(r.payload->>'amount','')::numeric, 0)
    from records r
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
      and coalesce(r.payload->>'direction','') in ('OUTGOING','INCOMING')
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
  )
  select e.broker_uuid, e.currency_code, sum(e.amount)
  from entries e
  where coalesce(e.currency_code,'') <> ''
  group by e.broker_uuid, e.currency_code
  order by e.broker_uuid, e.currency_code;
end;
$$;

revoke all on function public.get_broker_cash_balances() from public;
revoke all on function public.get_broker_cash_balances() from anon;
grant execute on function public.get_broker_cash_balances() to authenticated;

create or replace function public.get_pending_balance_remittances()
returns table(remittance_id bigint,tracking_number text,date text,direction text,amount numeric,currency_code text,sender_name text,receiver_name text,payer_party_name text,forwarded_broker_uuid uuid)
language plpgsql security definer set search_path=public
as $$
declare v_user uuid:=auth.uid();
begin
 if v_user is null or not exists (select 1 from public.user_profiles p where p.user_id=v_user and p.active=true and (p.role='admin' or ('balance'=any(p.allowed_modules)))) then
  raise exception 'اجازه مشاهده حواله‌های پرداخت‌نشده را ندارید';
 end if;
 return query select (fr.payload->>'id')::bigint,coalesce(fr.payload->>'tracking_number',fr.payload->>'id'),fr.payload->>'date',fr.payload->>'direction',
 case when coalesce(nullif(fr.payload->>'amount','')::numeric,0)>0 then coalesce(nullif(fr.payload->>'amount','')::numeric,0) else coalesce(nullif(fr.payload->>'payment_amount','')::numeric,0) end,
 case when coalesce(nullif(fr.payload->>'amount','')::numeric,0)>0 then fr.payload->>'currency_code' else fr.payload->>'payment_currency_code' end,
 fr.payload->>'sender_name',fr.payload->>'receiver_name',fr.payload->>'payer_party_name',nullif(fr.payload->>'forwarded_broker_uuid','')::uuid
 from public.financial_records fr where fr.deleted_at is null and fr.source_table='remittances' and fr.payload->>'status'='PENDING'
 order by fr.payload->>'date' desc,(fr.payload->>'id')::bigint desc;
end;
$$;
revoke all on function public.get_pending_balance_remittances() from public;
revoke all on function public.get_pending_balance_remittances() from anon;
grant execute on function public.get_pending_balance_remittances() to authenticated;