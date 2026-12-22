-- DRAFT ONLY — DO NOT APPLY TO ANY DATABASE YET.
-- This file intentionally lives outside supabase/migrations so normal
-- migration deployment cannot apply it accidentally.
--
-- Purpose: additive center identity foundation only.
-- This draft does NOT assign any existing user/data to a center,
-- change RLS policies, alter existing indexes, or modify Auth identities.
--
-- Before promotion to a real migration:
-- 1. Reconcile repository migrations against the live migration ledger.
-- 2. Review the live schema and constraints again.
-- 3. Prepare a separately approved legacy-center assignment transaction.
-- 4. Prepare the complete replacement RLS/function/trigger policy set.
-- 5. Test against a disposable database snapshot and prove rollback.

begin;

create table if not exists public.centers (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references auth.users(id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  status text not null default 'active'
    check (status in ('active', 'suspended')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.centers is
  'Center registry. Existing users and data are intentionally not backfilled by the foundation migration.';
comment on column public.centers.owner_user_id is
  'The independently authenticated manager account that owns this center.';

alter table public.user_profiles
  add column if not exists center_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.user_profiles'::regclass
      and conname = 'user_profiles_center_id_fkey'
  ) then
    alter table public.user_profiles
      add constraint user_profiles_center_id_fkey
      foreign key (center_id)
      references public.centers(id)
      on delete restrict
      not valid;
  end if;
end
$$;

create index if not exists idx_user_profiles_center_id
  on public.user_profiles(center_id)
  where center_id is not null;

-- Keep center registry inaccessible to client roles until the complete
-- center-aware authorization model is installed. Service-role provisioning
-- is performed only by a separately reviewed server-side function.
alter table public.centers enable row level security;
revoke all on table public.centers from anon, authenticated;
grant all on table public.centers to service_role;

commit;

-- Expected safe postconditions if this draft is later approved and applied:
-- * Existing user_profiles rows keep center_id NULL.
-- * Existing Auth users, passwords, emails, roles, devices and sessions are untouched.
-- * Existing financial/business rows, IDs, indexes, policies and storage objects are untouched.
-- * No user can access or create a center through the client API yet.
-- * The application must not create/use a new-center namespace until a trusted
--   server provisioning flow assigns a verified center membership.
