DROP POLICY IF EXISTS "employees read assigned broker account" ON public.broker_accounts;
CREATE POLICY "employees read assigned broker account"
ON public.broker_accounts FOR SELECT TO authenticated
USING (
  active = true
  AND EXISTS (
    SELECT 1
    FROM public.user_profiles p
    JOIN public.user_devices d ON d.user_id = p.user_id
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'employee'
      AND p.active = true
      AND p.assigned_broker_uuid = broker_accounts.id
      AND d.status = 'approved'
  )
  AND (SELECT private.current_user_can_access_source('brokers'))
);
