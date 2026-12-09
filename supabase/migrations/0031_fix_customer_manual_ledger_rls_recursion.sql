-- Avoid recursive RLS evaluation when validating an employee-owned customer
-- reference from another financial_records row. The helper runs as a restricted
-- SECURITY DEFINER function and derives the owner only from auth.uid().

CREATE OR REPLACE FUNCTION private.employee_owns_customer_ledger(
  p_payload jsonb,
  p_broker_uuid uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.financial_records c
      WHERE c.source_table = 'customers'
        AND c.origin_device_id::text = p_payload->'_sync_refs'->'customer_id'->>'origin_device_id'
        AND c.local_id = p_payload->'_sync_refs'->'customer_id'->>'local_id'
        AND c.broker_uuid = p_broker_uuid
        AND c.payload->>'owner_user_id' = (SELECT auth.uid())::text
        AND c.deleted_at IS NULL
    );
$function$;

REVOKE ALL ON FUNCTION private.employee_owns_customer_ledger(jsonb,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.employee_owns_customer_ledger(jsonb,uuid) TO authenticated;

DROP POLICY IF EXISTS "employees create own customer manual ledger entries" ON public.financial_records;
CREATE POLICY "employees create own customer manual ledger entries"
ON public.financial_records FOR INSERT TO authenticated
WITH CHECK (
  source_table = 'customer_manual_ledger'
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND created_by = (SELECT auth.uid())
  AND updated_by = (SELECT auth.uid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND (SELECT private.employee_owns_customer_ledger(payload,broker_uuid))
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid())
      AND d.status = 'approved'
      AND d.device_fingerprint = financial_records.origin_device_id::text
  )
);

DROP POLICY IF EXISTS "employees update own customer manual ledger entries" ON public.financial_records;
CREATE POLICY "employees update own customer manual ledger entries"
ON public.financial_records FOR UPDATE TO authenticated
USING (
  source_table = 'customer_manual_ledger'
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND (SELECT private.employee_owns_customer_ledger(payload,broker_uuid))
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid()) AND d.status = 'approved'
  )
)
WITH CHECK (
  source_table = 'customer_manual_ledger'
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND updated_by = (SELECT auth.uid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND (SELECT private.employee_owns_customer_ledger(payload,broker_uuid))
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid()) AND d.status = 'approved'
  )
);
