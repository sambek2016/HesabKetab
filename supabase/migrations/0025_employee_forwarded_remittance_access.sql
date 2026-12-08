CREATE POLICY "employees read remittances forwarded to assigned broker"
ON public.financial_records
FOR SELECT
USING (
  deleted_at IS NULL
  AND source_table = 'remittances'
  AND payload ->> 'forwarded_broker_uuid' = (SELECT public.current_active_employee_broker_uuid())::text
  AND (SELECT private.current_user_can_access_source(financial_records.source_table))
  AND EXISTS (
    SELECT 1
    FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid())
      AND d.status = 'approved'
  )
);
