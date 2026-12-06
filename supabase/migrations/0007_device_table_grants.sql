-- 0007: grant authenticated users table privileges required by RLS-protected device screens.
-- RLS policies still restrict which rows can be read or changed.
grant select on table public.device_access_settings to authenticated;
grant select on table public.user_devices to authenticated;
grant select on table public.user_profiles to authenticated;
grant update on table public.device_access_settings to authenticated;
grant update on table public.user_devices to authenticated;
