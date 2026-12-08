CREATE OR REPLACE FUNCTION private.current_user_can_access_source(p_source_table text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles p
    JOIN public.user_devices d ON d.user_id = p.user_id
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'employee'
      AND p.active = true
      AND d.status = 'approved'
      AND CASE
        WHEN p_source_table IN ('exchange_rates','rate_history','exchange_transactions')
          THEN p.allowed_modules && ARRAY['exchange','reports','balance','reportCenter']::text[]
        WHEN p_source_table = 'remittances'
          THEN p.allowed_modules && ARRAY['remittances','reports','balance','reportCenter']::text[]
        WHEN p_source_table IN ('customers','customer_ledger','customer_manual_ledger')
          THEN p.allowed_modules && ARRAY['customers','parties','reports','balance','reportCenter']::text[]
        WHEN p_source_table IN ('brokers','broker_ledger','broker_exchange_ledger','broker_payment_ledger')
          THEN p.allowed_modules && ARRAY['brokers','parties','reports','balance','reportCenter']::text[]
        WHEN p_source_table IN ('payments','products','account_transactions','transaction_items')
          THEN p.allowed_modules && ARRAY['payments','reports','balance','reportCenter']::text[]
        WHEN p_source_table = 'expenses'
          THEN p.allowed_modules && ARRAY['expenses','reports','balance','reportCenter']::text[]
        ELSE false
      END
  );
$function$;

REVOKE ALL ON FUNCTION private.current_user_can_access_source(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.current_user_can_access_source(text) TO authenticated;
