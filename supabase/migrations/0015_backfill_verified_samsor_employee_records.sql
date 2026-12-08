-- Attribute only records with verifiable employee ownership or exact synced links.
-- Never guess broker ownership for legacy payments or exchange transactions.
UPDATE public.financial_records f
SET broker_uuid = '600a1099-fb19-458f-8c2d-38bdfd10928e'::uuid,
    updated_at = now()
WHERE f.deleted_at IS NULL
  AND f.broker_uuid IS NULL
  AND (
    (f.source_table = 'customers'
      AND f.payload->>'owner_user_id' = '5e762aec-ca61-489e-aa54-bbac33d5961d')
    OR
    (f.source_table = 'expenses'
      AND f.payload->>'owner_user_id' = '5e762aec-ca61-489e-aa54-bbac33d5961d')
  );

UPDATE public.financial_records f
SET broker_uuid = '600a1099-fb19-458f-8c2d-38bdfd10928e'::uuid,
    updated_at = now()
WHERE f.deleted_at IS NULL
  AND f.broker_uuid IS NULL
  AND f.source_table = 'customer_ledger'
  AND EXISTS (
    SELECT 1
    FROM public.financial_records c
    WHERE c.source_table = 'customers'
      AND c.local_id = f.payload->'_sync_refs'->'customer_id'->>'local_id'
      AND c.origin_device_id = (f.payload->'_sync_refs'->'customer_id'->>'origin_device_id')::uuid
      AND c.payload->>'owner_user_id' = '5e762aec-ca61-489e-aa54-bbac33d5961d'
  )
  AND EXISTS (
    SELECT 1
    FROM public.financial_records r
    WHERE r.source_table = 'remittances'
      AND r.local_id = f.payload->'_sync_refs'->'remittance_id'->>'local_id'
      AND r.origin_device_id = (f.payload->'_sync_refs'->'remittance_id'->>'origin_device_id')::uuid
      AND r.broker_uuid = '600a1099-fb19-458f-8c2d-38bdfd10928e'::uuid
  );
