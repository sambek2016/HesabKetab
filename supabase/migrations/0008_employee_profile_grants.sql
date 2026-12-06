-- 0008: allow administrators to update employee profile fields through RLS.
grant update on table public.user_profiles to authenticated;
