-- Temporary security lockdown:
-- Employee-to-broker identity is not yet stable across devices.
-- Keep admin full access, but deny employee access to central financial records
-- until stable broker identities and server-side operation policies are implemented.

drop policy if exists "employee read assigned broker records"
  on public.financial_records;

drop policy if exists "employee insert assigned broker records"
  on public.financial_records;

drop policy if exists "employee update assigned broker records"
  on public.financial_records;

-- The existing "admin full access financial records" policy remains unchanged.
-- Authenticated table grants remain, but RLS denies employees because no
-- employee policy grants access. service_role continues to bypass RLS.
