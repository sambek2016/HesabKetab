-- Employees may read every historical/current record authored by the center.
-- Existing broker-scoped read policies remain in place, and write policies are unchanged.
-- Keep the SECURITY DEFINER helper outside exposed schemas.
CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.is_center_authored_record(p_author_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles author
    WHERE author.user_id = p_author_id
      AND author.role = 'admin'
  );
$function$;

REVOKE ALL ON FUNCTION private.is_center_authored_record(uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_center_authored_record(uuid) TO authenticated;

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
  AND (SELECT private.is_center_authored_record(financial_records.created_by))
);
