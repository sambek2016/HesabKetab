create extension if not exists pg_net with schema extensions;

create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  broker_uuid uuid not null,
  expo_push_token text not null unique,
  platform text not null default 'android' check (platform in ('android','ios')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, public;
grant select, insert, update, delete on public.push_devices to authenticated;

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

create table if not exists public.remittance_push_outbox (
  id uuid primary key default gen_random_uuid(),
  source_record_id uuid not null references public.financial_records(id) on delete cascade,
  event_type text not null check (event_type in ('incoming_received','incoming_paid')),
  broker_uuid uuid not null,
  tracking_number text,
  amount numeric,
  currency_code text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  recipient_count integer,
  ticket_results jsonb,
  unique (source_record_id, event_type)
);
alter table public.remittance_push_outbox enable row level security;
revoke all on public.remittance_push_outbox from anon, authenticated, public;
grant all on public.remittance_push_outbox to service_role;

create or replace function public.enqueue_remittance_push_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_event_type text;
  v_outbox_id uuid;
  v_created_at timestamptz;
begin
  if new.source_table <> 'remittances' or new.deleted_at is not null
     or not (
       coalesce(new.payload->>'direction','') = 'INCOMING'
       or (
         coalesce(new.payload->>'direction','') = 'OUTGOING'
         and upper(coalesce(new.payload->>'sender_party_type','')) = 'CENTER'
         and upper(coalesce(new.payload->>'payer_party_type','')) = 'BROKER'
       )
     ) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    begin
      v_created_at := nullif(new.payload->>'created_at','')::timestamptz;
    exception when others then
      v_created_at := new.created_at;
    end;
    if coalesce(v_created_at, new.created_at) < now() - interval '15 minutes' then
      return new;
    end if;
    v_event_type := case when upper(coalesce(new.payload->>'status','')) = 'PAID'
      then 'incoming_paid' else 'incoming_received' end;
  else
    if upper(coalesce(old.payload->>'status','')) = 'PAID'
       or upper(coalesce(new.payload->>'status','')) <> 'PAID' then
      return new;
    end if;
    v_event_type := 'incoming_paid';
  end if;

  if new.broker_uuid is null then return new; end if;

  insert into public.remittance_push_outbox
    (source_record_id,event_type,broker_uuid,tracking_number,amount,currency_code)
  values (
    new.id,v_event_type,new.broker_uuid,
    nullif(new.payload->>'tracking_number',''),
    nullif(coalesce(new.payload->>'payment_amount',new.payload->>'amount'),'')::numeric,
    nullif(coalesce(new.payload->>'payment_currency_code',new.payload->>'currency_code'),'')
  )
  on conflict (source_record_id,event_type) do nothing
  returning id into v_outbox_id;

  if v_outbox_id is not null then
    perform net.http_post(
      url := 'https://ffciifhgodnhhnuokzdt.supabase.co/functions/v1/dispatch-remittance-push',
      body := jsonb_build_object('event_id',v_outbox_id),
      headers := jsonb_build_object('Content-Type','application/json'),
      timeout_milliseconds := 5000
    );
  end if;
  return new;
end;
$$;

revoke all on function public.enqueue_remittance_push_event() from public, anon, authenticated;
drop trigger if exists financial_records_remittance_push on public.financial_records;
create trigger financial_records_remittance_push
after insert or update of payload, broker_uuid, deleted_at
on public.financial_records for each row
execute function public.enqueue_remittance_push_event();

update public.push_devices d set active=false, updated_at=now()
from public.user_profiles p
where p.user_id=d.user_id and p.role='admin' and d.active=true;
