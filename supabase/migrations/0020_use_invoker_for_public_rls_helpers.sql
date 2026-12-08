CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles p
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'admin'
      AND p.active = true
  );
$function$;

CREATE OR REPLACE FUNCTION public.current_active_employee_broker_uuid()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT p.assigned_broker_uuid
  FROM public.user_profiles p
  WHERE p.user_id = (SELECT auth.uid())
    AND p.role = 'employee'
    AND p.active = true
    AND p.assigned_broker_uuid IS NOT NULL
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated;
REVOKE ALL ON FUNCTION public.current_active_employee_broker_uuid() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_active_employee_broker_uuid() TO authenticated;
