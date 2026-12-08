-- 0019: grant authenticated users table-level SELECT on canonical broker accounts.
-- RLS policies from 0010 continue to restrict rows:
-- admins can read/manage all rows; employees can read only their assigned active broker.
-- Without this table privilege, PostgREST returns "permission denied for table broker_accounts"
-- before the RLS policies can be evaluated.

grant select on table public.broker_accounts to authenticated;
