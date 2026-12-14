-- Allow an employee to mark their own pending outgoing remittance as paid.
-- Keep all remittance details immutable; only payment actor/status metadata may change.
-- The existing actor-email trigger continues to verify paid_by_email against Auth.

do $migration$
declare
  v_definition text;
  v_old text := $old$
       OR NEW.payload->>'paid_by_user_id' IS DISTINCT FROM OLD.payload->>'paid_by_user_id'
       OR NEW.payload->>'paid_by_name' IS DISTINCT FROM OLD.payload->>'paid_by_name'
       OR NEW.payload->>'status' IS NULL
       OR NEW.payload->>'status' NOT IN ('PENDING', 'CANCELLED') THEN
      RAISE EXCEPTION 'Employees may only edit or cancel their own pending outgoing remittances';
    END IF;
    RETURN NEW;
$old$;
  v_new text := $new$
       OR NEW.payload->>'status' IS NULL
       OR NEW.payload->>'status' NOT IN ('PENDING', 'CANCELLED', 'PAID')
       OR (
         NEW.payload->>'status' <> 'PAID'
         AND (
           NEW.payload->>'paid_by_user_id' IS DISTINCT FROM OLD.payload->>'paid_by_user_id'
           OR NEW.payload->>'paid_by_name' IS DISTINCT FROM OLD.payload->>'paid_by_name'
           OR NEW.payload->>'paid_by_email' IS DISTINCT FROM OLD.payload->>'paid_by_email'
           OR NEW.payload->>'paid_at' IS DISTINCT FROM OLD.payload->>'paid_at'
         )
       )
       OR (
         NEW.payload->>'status' = 'PAID'
         AND (
           NEW.payload->>'paid_by_user_id' IS DISTINCT FROM (SELECT auth.uid())::text
           OR NEW.payload->>'paid_by_name' IS DISTINCT FROM v_expected_payer_name
           OR (NEW.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', 'paid_by_email', 'paid_at', '_sync_refs'])
              IS DISTINCT FROM
              (OLD.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', 'paid_by_email', 'paid_at', '_sync_refs'])
         )
       ) THEN
      RAISE EXCEPTION 'Employees may only edit or pay their own pending outgoing remittances';
    END IF;
    RETURN NEW;
$new$;
begin
  select pg_get_functiondef('public.guard_employee_financial_record_identity()'::regprocedure)
    into v_definition;

  if position(v_old in v_definition) = 0 then
    raise exception 'Expected employee remittance permission block was not found; migration aborted';
  end if;

  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'Expected exactly one employee remittance permission block; migration aborted';
  end if;

  execute replace(v_definition, v_old, v_new);
end;
$migration$;
