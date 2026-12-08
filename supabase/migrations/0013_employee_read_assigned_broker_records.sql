-- Allow employees to read every financial record assigned to their canonical broker.
-- Writes remain governed by the existing, narrower INSERT/UPDATE policies.
DROP POLICY IF EXISTS "employees read assigned remittances customers expenses" ON public.financial_records;

CREATE POLICY "employees read all assigned broker records"
ON public.financial_records
FOR SELECT
TO authenticated
USING (
  deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND EXISTS (
    SELECT 1
    FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid())
      AND d.status = 'approved'
  )
);
