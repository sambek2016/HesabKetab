-- Enforce employee module permissions at the data API boundary.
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
          THEN p.allowed_modules && ARRAY['exchange','reports','balance']::text[]
        WHEN p_source_table = 'remittances'
          THEN p.allowed_modules && ARRAY['remittances','reports','balance']::text[]
        WHEN p_source_table IN ('customers','customer_ledger','customer_manual_ledger')
          THEN p.allowed_modules && ARRAY['customers','reports','balance']::text[]
        WHEN p_source_table IN ('brokers','broker_ledger','broker_exchange_ledger','broker_payment_ledger')
          THEN p.allowed_modules && ARRAY['brokers','reports','balance']::text[]
        WHEN p_source_table IN ('payments','products','account_transactions','transaction_items')
          THEN p.allowed_modules && ARRAY['payments','reports','balance']::text[]
        WHEN p_source_table = 'expenses'
          THEN p.allowed_modules && ARRAY['expenses','reports','balance']::text[]
        ELSE false
      END
  );
$function$;

REVOKE ALL ON FUNCTION private.current_user_can_access_source(text) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_can_access_source(text) TO authenticated;

DROP POLICY IF EXISTS "employees read all assigned broker records" ON public.financial_records;
CREATE POLICY "employees read all assigned broker records"
ON public.financial_records FOR SELECT TO authenticated
USING (
  deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid()) AND d.status = 'approved'
  )
);

DROP POLICY IF EXISTS "employees read all center registered records" ON public.financial_records;
CREATE POLICY "employees read all center registered records"
ON public.financial_records FOR SELECT TO authenticated
USING (
  deleted_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.user_profiles p
    JOIN public.user_devices d ON d.user_id = p.user_id
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'employee'
      AND p.active = true
      AND p.assigned_broker_uuid IS NOT NULL
      AND d.status = 'approved'
  )
  AND (SELECT private.is_center_authored_record(financial_records.created_by))
  AND (SELECT private.current_user_can_access_source(source_table))
);

DROP POLICY IF EXISTS "employees read center customers expenses" ON public.financial_records;
CREATE POLICY "employees read center customers expenses"
ON public.financial_records FOR SELECT TO authenticated
USING (
  deleted_at IS NULL
  AND source_table IN ('customers','expenses')
  AND COALESCE(payload ->> 'owner_user_id','') = ''
  AND EXISTS (
    SELECT 1
    FROM public.user_profiles p
    JOIN public.user_devices d ON d.user_id = p.user_id
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'employee'
      AND p.active = true
      AND d.status = 'approved'
  )
  AND (SELECT private.current_user_can_access_source(source_table))
);

DROP POLICY IF EXISTS "employees read shared exchange rates" ON public.financial_records;
CREATE POLICY "employees read shared exchange rates"
ON public.financial_records FOR SELECT TO authenticated
USING (
  deleted_at IS NULL
  AND broker_uuid IS NULL
  AND source_table IN ('exchange_rates','rate_history')
  AND (SELECT public.current_active_employee_broker_uuid()) IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid()) AND d.status = 'approved'
  )
  AND (SELECT private.current_user_can_access_source(source_table))
);

DROP POLICY IF EXISTS "employees create own customers and expenses" ON public.financial_records;
CREATE POLICY "employees create own customers and expenses"
ON public.financial_records FOR INSERT TO authenticated
WITH CHECK (
  source_table IN ('customers','expenses')
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND (payload ->> 'owner_user_id') = (SELECT auth.uid())::text
  AND created_by = (SELECT auth.uid())
  AND updated_by = (SELECT auth.uid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid())
      AND d.status = 'approved'
      AND d.device_fingerprint = financial_records.origin_device_id::text
  )
);

DROP POLICY IF EXISTS "employees create own outgoing remittances" ON public.financial_records;
CREATE POLICY "employees create own outgoing remittances"
ON public.financial_records FOR INSERT TO authenticated
WITH CHECK (
  source_table = 'remittances'
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND created_by = (SELECT auth.uid())
  AND updated_by = (SELECT auth.uid())
  AND payload ->> 'direction' = 'OUTGOING'
  AND payload ->> 'status' = 'PENDING'
  AND payload ->> 'created_by_user_id' = (SELECT auth.uid())::text
  AND (SELECT private.current_user_can_access_source(source_table))
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid())
      AND d.status = 'approved'
      AND d.device_fingerprint = financial_records.origin_device_id::text
  )
);

DROP POLICY IF EXISTS "employees update own customers and expenses" ON public.financial_records;
CREATE POLICY "employees update own customers and expenses"
ON public.financial_records FOR UPDATE TO authenticated
USING (
  source_table IN ('customers','expenses')
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND (payload ->> 'owner_user_id') = (SELECT auth.uid())::text
  AND (SELECT private.current_user_can_access_source(source_table))
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid()) AND d.status = 'approved'
  )
)
WITH CHECK (
  source_table IN ('customers','expenses')
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND (payload ->> 'owner_user_id') = (SELECT auth.uid())::text
  AND updated_by = (SELECT auth.uid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid()) AND d.status = 'approved'
  )
);

DROP POLICY IF EXISTS "employees update permitted remittances" ON public.financial_records;
CREATE POLICY "employees update permitted remittances"
ON public.financial_records FOR UPDATE TO authenticated
USING (
  source_table = 'remittances'
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid()) AND d.status = 'approved'
  )
)
WITH CHECK (
  source_table = 'remittances'
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND updated_by = (SELECT auth.uid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid()) AND d.status = 'approved'
  )
);

-- SECURITY DEFINER trigger functions are callable only through their triggers.
-- RPC functions remain callable by authenticated users and enforce admin/owner checks internally.
DO $block$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS signature, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f.signature);
    IF f.proname IN (
      'admin_assign_employee_broker',
      'admin_link_broker_source',
      'admin_register_broker_identity',
      'admin_set_device_limit',
      'admin_set_device_status',
      'current_active_employee_broker_uuid',
      'is_active_admin',
      'request_my_device'
    ) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.signature);
    ELSE
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', f.signature);
    END IF;
  END LOOP;
END
$block$;

CREATE INDEX IF NOT EXISTS broker_account_sources_broker_uuid_idx
  ON public.broker_account_sources(broker_uuid);
CREATE INDEX IF NOT EXISTS broker_accounts_created_by_idx
  ON public.broker_accounts(created_by);
CREATE INDEX IF NOT EXISTS financial_records_created_by_idx
  ON public.financial_records(created_by);
CREATE INDEX IF NOT EXISTS financial_records_updated_by_idx
  ON public.financial_records(updated_by);

DROP POLICY IF EXISTS "Users can read own profile" ON public.user_profiles;
CREATE POLICY "Users can read own profile"
ON public.user_profiles FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = user_id);
