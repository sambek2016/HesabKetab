-- Allow employees to sync manual ledger entries only for customers they own
-- under their assigned canonical broker.

CREATE POLICY "employees create own customer manual ledger entries"
ON public.financial_records
FOR INSERT TO authenticated
WITH CHECK (
  source_table = 'customer_manual_ledger'
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND created_by = (SELECT auth.uid())
  AND updated_by = (SELECT auth.uid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND EXISTS (
    SELECT 1 FROM public.financial_records c
    WHERE c.source_table = 'customers'
      AND c.origin_device_id::text = payload->'_sync_refs'->'customer_id'->>'origin_device_id'
      AND c.local_id = payload->'_sync_refs'->'customer_id'->>'local_id'
      AND c.broker_uuid = financial_records.broker_uuid
      AND c.payload->>'owner_user_id' = (SELECT auth.uid())::text
      AND c.deleted_at IS NULL
  )
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid())
      AND d.status = 'approved'
      AND d.device_fingerprint = financial_records.origin_device_id::text
  )
);

CREATE POLICY "employees update own customer manual ledger entries"
ON public.financial_records
FOR UPDATE TO authenticated
USING (
  source_table = 'customer_manual_ledger'
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND EXISTS (
    SELECT 1 FROM public.financial_records c
    WHERE c.source_table = 'customers'
      AND c.origin_device_id::text = payload->'_sync_refs'->'customer_id'->>'origin_device_id'
      AND c.local_id = payload->'_sync_refs'->'customer_id'->>'local_id'
      AND c.broker_uuid = financial_records.broker_uuid
      AND c.payload->>'owner_user_id' = (SELECT auth.uid())::text
      AND c.deleted_at IS NULL
  )
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid()) AND d.status = 'approved'
  )
)
WITH CHECK (
  source_table = 'customer_manual_ledger'
  AND deleted_at IS NULL
  AND broker_uuid = (SELECT public.current_active_employee_broker_uuid())
  AND updated_by = (SELECT auth.uid())
  AND (SELECT private.current_user_can_access_source(source_table))
  AND EXISTS (
    SELECT 1 FROM public.financial_records c
    WHERE c.source_table = 'customers'
      AND c.origin_device_id::text = payload->'_sync_refs'->'customer_id'->>'origin_device_id'
      AND c.local_id = payload->'_sync_refs'->'customer_id'->>'local_id'
      AND c.broker_uuid = financial_records.broker_uuid
      AND c.payload->>'owner_user_id' = (SELECT auth.uid())::text
      AND c.deleted_at IS NULL
  )
  AND EXISTS (
    SELECT 1 FROM public.user_devices d
    WHERE d.user_id = (SELECT auth.uid()) AND d.status = 'approved'
  )
);

CREATE OR REPLACE FUNCTION public.guard_employee_financial_record_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_role text;
  v_active boolean;
  v_assigned_broker uuid;
  v_display_name text;
  v_expected_payer_name text;
  v_creator_user_id uuid;
  v_creator_role text;
BEGIN
  SELECT p.role, p.active, p.assigned_broker_uuid, p.display_name
    INTO v_role, v_active, v_assigned_broker, v_display_name
  FROM public.user_profiles p
  WHERE p.user_id = (SELECT auth.uid());

  IF v_role IS DISTINCT FROM 'employee' THEN
    RETURN NEW;
  END IF;
  IF NOT coalesce(v_active, false) OR v_assigned_broker IS NULL THEN
    RAISE EXCEPTION 'Active employee broker assignment required';
  END IF;

  IF NEW.source_table IN ('customers', 'expenses') THEN
    IF NEW.broker_uuid IS DISTINCT FROM v_assigned_broker
       OR NEW.payload->>'owner_user_id' IS DISTINCT FROM (SELECT auth.uid())::text
       OR NEW.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Employees may only sync their own customer and expense records';
    END IF;
    IF TG_OP = 'INSERT' THEN
      IF NEW.created_by IS DISTINCT FROM (SELECT auth.uid())
         OR NEW.updated_by IS DISTINCT FROM (SELECT auth.uid()) THEN
        RAISE EXCEPTION 'Invalid employee record author';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.source_table IS DISTINCT FROM OLD.source_table
       OR NEW.local_id IS DISTINCT FROM OLD.local_id
       OR NEW.origin_device_id IS DISTINCT FROM OLD.origin_device_id
       OR NEW.broker_uuid IS DISTINCT FROM OLD.broker_uuid
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR OLD.payload->>'owner_user_id' IS DISTINCT FROM (SELECT auth.uid())::text
       OR NEW.payload->>'owner_user_id' IS DISTINCT FROM OLD.payload->>'owner_user_id'
       OR NEW.updated_by IS DISTINCT FROM (SELECT auth.uid())
       OR OLD.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Employee record identity and owner cannot be changed';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.source_table = 'customer_manual_ledger' THEN
    IF NEW.broker_uuid IS DISTINCT FROM v_assigned_broker
       OR NEW.deleted_at IS NOT NULL
       OR NOT EXISTS (
         SELECT 1 FROM public.financial_records c
         WHERE c.source_table = 'customers'
           AND c.origin_device_id::text = NEW.payload->'_sync_refs'->'customer_id'->>'origin_device_id'
           AND c.local_id = NEW.payload->'_sync_refs'->'customer_id'->>'local_id'
           AND c.broker_uuid = v_assigned_broker
           AND c.payload->>'owner_user_id' = (SELECT auth.uid())::text
           AND c.deleted_at IS NULL
       ) THEN
      RAISE EXCEPTION 'Employees may only sync ledger entries for their own assigned-broker customers';
    END IF;
    IF TG_OP = 'INSERT' THEN
      IF NEW.created_by IS DISTINCT FROM (SELECT auth.uid())
         OR NEW.updated_by IS DISTINCT FROM (SELECT auth.uid()) THEN
        RAISE EXCEPTION 'Invalid employee ledger author';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.source_table IS DISTINCT FROM OLD.source_table
       OR NEW.local_id IS DISTINCT FROM OLD.local_id
       OR NEW.origin_device_id IS DISTINCT FROM OLD.origin_device_id
       OR NEW.broker_uuid IS DISTINCT FROM OLD.broker_uuid
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.updated_by IS DISTINCT FROM (SELECT auth.uid())
       OR OLD.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Employee ledger identity cannot be changed';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.source_table IS DISTINCT FROM 'remittances'
     OR NEW.broker_uuid IS DISTINCT FROM v_assigned_broker
     OR NEW.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Employees may only sync assigned-broker remittances';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.created_by IS DISTINCT FROM (SELECT auth.uid())
       OR NEW.updated_by IS DISTINCT FROM (SELECT auth.uid())
       OR NEW.payload->>'direction' IS DISTINCT FROM 'OUTGOING'
       OR NEW.payload->>'status' IS DISTINCT FROM 'PENDING'
       OR NEW.payload->>'created_by_user_id' IS DISTINCT FROM (SELECT auth.uid())::text THEN
      RAISE EXCEPTION 'Employees may only create their own outgoing pending remittances';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.source_table IS DISTINCT FROM OLD.source_table
     OR NEW.local_id IS DISTINCT FROM OLD.local_id
     OR NEW.origin_device_id IS DISTINCT FROM OLD.origin_device_id
     OR NEW.broker_id IS DISTINCT FROM OLD.broker_id
     OR NEW.broker_uuid IS DISTINCT FROM OLD.broker_uuid
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.updated_by IS DISTINCT FROM (SELECT auth.uid())
     OR OLD.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Remittance identity and creator cannot be changed';
  END IF;

  BEGIN
    v_creator_user_id := nullif(OLD.payload->>'created_by_user_id', '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_creator_user_id := NULL;
  END;
  v_creator_user_id := coalesce(v_creator_user_id, OLD.created_by);
  SELECT p.role INTO v_creator_role
  FROM public.user_profiles p
  WHERE p.user_id = v_creator_user_id;

  IF OLD.payload->>'direction' = 'OUTGOING'
     AND OLD.payload->>'created_by_user_id' = (SELECT auth.uid())::text
     AND v_creator_role = 'employee'
     AND OLD.payload->>'status' = 'PENDING' THEN
    IF NEW.payload->>'direction' IS DISTINCT FROM 'OUTGOING'
       OR NEW.payload->>'created_by_user_id' IS DISTINCT FROM (SELECT auth.uid())::text
       OR NEW.payload->>'broker_id' IS DISTINCT FROM OLD.payload->>'broker_id'
       OR NEW.payload->>'paid_by_user_id' IS DISTINCT FROM OLD.payload->>'paid_by_user_id'
       OR NEW.payload->>'paid_by_name' IS DISTINCT FROM OLD.payload->>'paid_by_name'
       OR NEW.payload->>'status' IS NULL
       OR NEW.payload->>'status' NOT IN ('PENDING', 'CANCELLED') THEN
      RAISE EXCEPTION 'Employees may only edit or cancel their own pending outgoing remittances';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.payload->>'direction' = 'OUTGOING'
     AND v_creator_role = 'admin'
     AND OLD.payload->>'status' = 'PENDING'
     AND NEW.payload->>'status' = 'PAID'
     AND NEW.payload->>'paid_by_user_id' = (SELECT auth.uid())::text THEN
    v_expected_payer_name := coalesce(
      nullif(v_display_name, ''),
      nullif((SELECT auth.jwt())->>'email', ''),
      'کاربر نامشخص'
    );
    IF NEW.payload->>'paid_by_name' IS DISTINCT FROM v_expected_payer_name
       OR (NEW.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', '_sync_refs'])
          IS DISTINCT FROM
          (OLD.payload - ARRAY['status', 'paid_by_user_id', 'paid_by_name', '_sync_refs']) THEN
      RAISE EXCEPTION 'Payment action may only change payment status and payer identity';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Employee is not permitted to change this remittance';
END;
$function$;
