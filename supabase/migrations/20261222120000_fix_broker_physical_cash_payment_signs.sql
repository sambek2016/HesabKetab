-- Correct broker-perspective physical cash signs for broker-linked payments.
-- RECEIVE means the center received money FROM the broker (broker cash decreases).
-- PAY means the center paid money TO the broker (broker cash increases).
-- This migration is source-controlled only; deploy only after non-production DB tests.
CREATE OR REPLACE FUNCTION public.get_broker_physical_cash_balances()
RETURNS TABLE(broker_uuid uuid, currency_code text, amount numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid(); v_role text; v_allowed_modules text[]; v_assigned_broker uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'برای دریافت بیلانس نقد باید وارد حساب شوید'; END IF;
  SELECT p.role,p.allowed_modules,p.assigned_broker_uuid INTO v_role,v_allowed_modules,v_assigned_broker
  FROM public.user_profiles p WHERE p.user_id=v_user AND p.active=true;
  IF v_role IS NULL THEN RAISE EXCEPTION 'حساب کاربری فعال نیست'; END IF;
  IF v_role<>'admin' AND NOT (v_role='employee' AND coalesce(v_allowed_modules,ARRAY[]::text[]) @> ARRAY['brokers']::text[]
    AND v_assigned_broker IS NOT NULL AND EXISTS(SELECT 1 FROM public.user_devices d WHERE d.user_id=v_user AND d.status='approved'))
  THEN RAISE EXCEPTION 'اجازه مشاهده بیلانس نقد صراف را ندارید'; END IF;
  RETURN QUERY
  WITH records AS (
    SELECT fr.source_table,fr.broker_uuid,fr.origin_device_id,fr.payload FROM public.financial_records fr
    WHERE fr.deleted_at IS NULL AND fr.source_table IN ('payments','customers','broker_exchange_ledger','exchange_transactions','remittances','expenses')
  ), cash_entries AS (
    SELECT coalesce(p.broker_uuid,c.broker_uuid,customer_owner.assigned_broker_uuid) AS broker_uuid,
      p.payload->>'currency_code' AS currency_code,
      CASE WHEN p.payload->>'type'='RECEIVE' THEN -coalesce(nullif(p.payload->>'amount','')::numeric,0)
           ELSE coalesce(nullif(p.payload->>'amount','')::numeric,0) END AS amount
    FROM records p
    LEFT JOIN records c ON c.source_table='customers' AND c.payload->>'id'=p.payload->>'customer_id'
      AND c.origin_device_id::text=coalesce(p.payload#>>'{_sync_refs,customer_id,origin_device_id}',p.origin_device_id::text)
    LEFT JOIN public.user_profiles customer_owner ON customer_owner.user_id=nullif(c.payload->>'owner_user_id','')::uuid AND customer_owner.active=true
    WHERE p.source_table='payments' AND coalesce(p.payload->>'currency_code','')<>'' AND coalesce(p.broker_uuid,c.broker_uuid,customer_owner.assigned_broker_uuid) IS NOT NULL
    UNION ALL
    SELECT l.broker_uuid AS broker_uuid,l.payload->>'currency_code' AS currency_code,coalesce(nullif(l.payload->>'amount','')::numeric,0) AS amount
    FROM records l WHERE l.source_table='broker_exchange_ledger' AND l.broker_uuid IS NOT NULL AND coalesce(l.payload->>'currency_code','')<>''
      AND NOT EXISTS(SELECT 1 FROM records t WHERE t.source_table='exchange_transactions' AND t.payload->>'id'=l.payload->>'exchange_transaction_id'
        AND t.origin_device_id::text=coalesce(l.payload#>>'{_sync_refs,exchange_transaction_id,origin_device_id}',l.origin_device_id::text)
        AND coalesce(nullif(t.payload->>'customer_id','')::numeric,0)>0)
    UNION ALL
    SELECT coalesce(r.broker_uuid,creator.assigned_broker_uuid) AS broker_uuid,
      CASE WHEN coalesce(nullif(r.payload->>'amount','')::numeric,0)>0 THEN r.payload->>'currency_code' ELSE r.payload->>'payment_currency_code' END AS currency_code,
      CASE WHEN coalesce(nullif(r.payload->>'amount','')::numeric,0)>0 THEN coalesce(nullif(r.payload->>'amount','')::numeric,0) ELSE coalesce(nullif(r.payload->>'payment_amount','')::numeric,0) END AS amount
    FROM records r LEFT JOIN public.user_profiles creator ON creator.user_id=nullif(r.payload->>'created_by_user_id','')::uuid AND creator.active=true
    WHERE r.source_table='remittances' AND coalesce(r.broker_uuid,creator.assigned_broker_uuid) IS NOT NULL
      AND r.payload->>'direction'='OUTGOING' AND r.payload->>'status' IN ('PENDING','PAID')
      AND coalesce(nullif(r.payload->>'sender_customer_id','')::numeric,0)<=0 AND coalesce(r.payload->>'sender_party_type','BROKER')='BROKER'
    UNION ALL
    SELECT coalesce(nullif(r.payload->>'forwarded_broker_uuid','')::uuid,r.broker_uuid) AS broker_uuid,
      r.payload->>'payment_currency_code' AS currency_code,-coalesce(nullif(r.payload->>'payment_amount','')::numeric,0) AS amount
    FROM records r
    WHERE r.source_table='remittances'
      AND coalesce(nullif(r.payload->>'forwarded_broker_uuid','')::uuid,r.broker_uuid) IS NOT NULL
      AND r.payload->>'direction'='INCOMING' AND r.payload->>'status'='PAID'
    UNION ALL
    SELECT coalesce(r.broker_uuid,creator.assigned_broker_uuid) AS broker_uuid,r.payload->>'fee_currency_code' AS currency_code,
      coalesce(nullif(r.payload->>'fee','')::numeric,0) AS amount
    FROM records r LEFT JOIN public.user_profiles creator ON creator.user_id=nullif(r.payload->>'created_by_user_id','')::uuid AND creator.active=true
    WHERE r.source_table='remittances' AND coalesce(r.broker_uuid,creator.assigned_broker_uuid) IS NOT NULL
      AND r.payload->>'direction'='OUTGOING' AND r.payload->>'status' IN ('PENDING','PAID')
      AND coalesce(nullif(r.payload->>'sender_customer_id','')::numeric,0)<=0
      AND coalesce(nullif(r.payload->>'fee','')::numeric,0)>0 AND coalesce(r.payload->>'sender_party_type','BROKER')='BROKER'
    UNION ALL
    SELECT coalesce(e.broker_uuid,up.assigned_broker_uuid) AS broker_uuid,e.payload->>'currency_code' AS currency_code,
      -abs(coalesce(nullif(e.payload->>'amount','')::numeric,0)) AS amount
    FROM records e LEFT JOIN public.user_profiles up ON up.user_id=nullif(e.payload->>'owner_user_id','')::uuid AND up.active=true
    WHERE e.source_table='expenses' AND coalesce(e.broker_uuid,up.assigned_broker_uuid) IS NOT NULL AND coalesce(e.payload->>'currency_code','')<>''
    UNION ALL
    SELECT o.broker_uuid AS broker_uuid,o.currency_code AS currency_code,o.opening_balance AS amount
    FROM public.daily_cash_openings o WHERE o.scope_type='broker' AND o.broker_uuid IS NOT NULL
  )
  SELECT x.broker_uuid,x.currency_code,sum(x.amount) FROM cash_entries x
  WHERE coalesce(x.currency_code,'')<>'' AND (v_role='admin' OR x.broker_uuid=v_assigned_broker)
  GROUP BY x.broker_uuid,x.currency_code ORDER BY x.broker_uuid,x.currency_code;
END;
$function$;
