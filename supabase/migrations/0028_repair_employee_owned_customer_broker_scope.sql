-- Repair employee-owned customers whose canonical broker scope was missing.
-- This allows the assigned employee to receive customer records already in the cloud.
UPDATE public.financial_records AS f
SET broker_uuid = p.assigned_broker_uuid
FROM public.user_profiles AS p
WHERE f.source_table = 'customers'
  AND f.deleted_at IS NULL
  AND f.broker_uuid IS NULL
  AND f.payload->>'owner_user_id' = p.user_id::text
  AND p.role = 'employee'
  AND p.active = true
  AND p.assigned_broker_uuid IS NOT NULL;

-- Cover the support-ticket foreign keys for efficient admin/user lookups.
CREATE INDEX IF NOT EXISTS support_tickets_created_by_idx
  ON public.support_tickets(created_by);
CREATE INDEX IF NOT EXISTS support_tickets_replied_by_idx
  ON public.support_tickets(replied_by);
