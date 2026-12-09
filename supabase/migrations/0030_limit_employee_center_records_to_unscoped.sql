-- Center-authored records are shared only when they are truly unscoped.
-- Broker-scoped records must be visible only through the assigned-broker or
-- forwarded-remittance policies.

DROP POLICY IF EXISTS "employees read all center registered records" ON public.financial_records;
CREATE POLICY "employees read all center registered records"
ON public.financial_records FOR SELECT TO authenticated
USING (
  deleted_at IS NULL
  AND broker_uuid IS NULL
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
  AND broker_uuid IS NULL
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
