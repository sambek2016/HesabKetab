-- Permit an assigned employee to attach the receipt for the remittance they are paying.
-- The receipt path must be inside this exact remittance's folder in the shared bucket.
DO $migration$
DECLARE
  v_definition text;
  v_old text := $old$IF NEW.payload->>'paid_by_name' IS DISTINCT FROM v_expected_payer_name
       OR (NEW.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', 'paid_by_email', 'paid_at', '_sync_refs'])
          IS DISTINCT FROM
          (OLD.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', 'paid_by_email', 'paid_at', '_sync_refs']) THEN$old$;
  v_new text := $new$IF NEW.payload->>'paid_by_name' IS DISTINCT FROM v_expected_payer_name
       OR (
         NEW.payload->>'image_path' IS DISTINCT FROM OLD.payload->>'image_path'
         AND (
           NEW.payload->>'image_path' IS NULL
           OR left(NEW.payload->>'image_path', length('receipts/' || OLD.id::text || '/'))
              <> 'receipts/' || OLD.id::text || '/'
         )
       )
       OR (NEW.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', 'paid_by_email', 'paid_at', 'image_path', '_sync_refs'])
          IS DISTINCT FROM
          (OLD.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', 'paid_by_email', 'paid_at', 'image_path', '_sync_refs']) THEN$new$;
  v_count integer;
BEGIN
  SELECT pg_get_functiondef('public.guard_employee_financial_record_identity()'::regprocedure)
    INTO v_definition;

  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Expected exactly two employee payment guard clauses, found %', v_count;
  END IF;

  v_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END;
$migration$;
