CREATE OR REPLACE FUNCTION private.enforce_employee_broker_before_activation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.role = 'employee'
     AND NEW.active = true
     AND NEW.assigned_broker_uuid IS NULL THEN
    NEW.active := false;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.enforce_employee_broker_before_activation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_employee_broker_before_activation ON public.user_profiles;
CREATE TRIGGER enforce_employee_broker_before_activation
BEFORE INSERT OR UPDATE OF role, active, assigned_broker_uuid
ON public.user_profiles
FOR EACH ROW
EXECUTE FUNCTION private.enforce_employee_broker_before_activation();
