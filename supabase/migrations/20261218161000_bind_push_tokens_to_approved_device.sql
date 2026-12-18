alter table public.push_devices
  add column if not exists device_id uuid references public.user_devices(id) on delete cascade;
alter table public.push_devices alter column device_id set not null;

drop policy if exists "Users manage own approved broker push devices" on public.push_devices;
create policy "Users manage own approved broker push devices"
on public.push_devices for all to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.user_profiles p
    where p.user_id = (select auth.uid())
      and p.active = true
      and p.assigned_broker_uuid = push_devices.broker_uuid
  )
  and exists (
    select 1 from public.user_devices d
    where d.id = push_devices.device_id
      and d.user_id = (select auth.uid())
      and d.status = 'approved'
  )
)
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.user_profiles p
    where p.user_id = (select auth.uid())
      and p.active = true
      and p.assigned_broker_uuid = push_devices.broker_uuid
  )
  and exists (
    select 1 from public.user_devices d
    where d.id = push_devices.device_id
      and d.user_id = (select auth.uid())
      and d.status = 'approved'
  )
);
