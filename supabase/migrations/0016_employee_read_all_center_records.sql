-- Employees may read every historical/current record authored by the center.
-- Existing broker-scoped read policies remain in place, and write policies are unchanged.
-- This exposes center-authored history as read-only; it does not transfer ownership.
DROP POLICY IF EXISTS "employees read all center registered records" ON public.financial_records;

CREATE POLICY "employees read all center registered records"
ON public.financial_records
FOR SELECT
TO authenticated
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
  AND EXISTS (
    SELECT 1
    FROM public.user_profiles author
    WHERE author.user_id = financial_records.created_by
      AND author.role = 'admin'
  )
);
