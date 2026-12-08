CREATE POLICY "admin delete device records"
ON public.user_devices
FOR DELETE
TO authenticated
USING ((SELECT public.is_active_admin()));
