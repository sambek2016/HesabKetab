-- Allow employees assigned to a broker to read shared currency rates.
-- These rows are global reference data, not broker-owned financial transactions.
CREATE POLICY "employees read shared exchange rates"
ON public.financial_records
FOR SELECT
TO authenticated
USING (
  deleted_at IS NULL
  AND broker_uuid IS NULL
  AND source_table IN ('exchange_rates', 'rate_history')
  AND public.current_active_employee_broker_uuid() IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid())
      AND d.status = 'approved'
  )
);
