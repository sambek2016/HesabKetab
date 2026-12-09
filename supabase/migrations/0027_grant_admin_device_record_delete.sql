-- Allow the admin-only device deletion policy to be evaluated for authenticated managers.
-- RLS remains enabled and the DELETE policy restricts rows to active admins.
GRANT DELETE ON TABLE public.user_devices TO authenticated, service_role;
