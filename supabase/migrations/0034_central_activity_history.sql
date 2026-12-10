-- 0034: central, append-only activity history for synchronized financial records.
create table if not exists public.activity_logs (
  id bigint generated always as identity primary key,
  source_table text not null,
  local_id text not null,
  operation text not null check (operation in ('ثبت','ویرایش','حذف')),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_name text not null default '',
  broker_uuid uuid references public.broker_accounts(id) on delete set null,
  details text not null default '',
  record_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists activity_logs_created_at_idx on public.activity_logs(created_at desc, id desc);
create index if not exists activity_logs_broker_idx on public.activity_logs(broker_uuid, created_at desc);
create index if not exists activity_logs_actor_idx on public.activity_logs(actor_user_id, created_at desc);

alter table public.activity_logs enable row level security;

create policy "admins read all activity logs"
on public.activity_logs for select to authenticated
using ((select public.is_active_admin()));

create policy "employees read permitted activity logs"
on public.activity_logs for select to authenticated
using (
  exists (
    select 1
    from public.user_profiles p
    join public.user_devices d on d.user_id = p.user_id
    where p.user_id = (select auth.uid())
      and p.role = 'employee'
      and p.active = true
      and d.status = 'approved'
  )
  and (
    actor_user_id = (select auth.uid())
    or broker_uuid = (select private.current_active_employee_broker_uuid())
    or record_payload->>'forwarded_broker_uuid' = (select private.current_active_employee_broker_uuid())::text
    or (
      broker_uuid is null
      and (select private.current_user_can_access_source(source_table))
    )
  )
);

create policy "authenticated append own activity logs"
on public.activity_logs for insert to authenticated
with check (
  actor_user_id = (select auth.uid())
  and (
    (select public.is_active_admin())
    or exists (
      select 1
      from public.user_profiles p
      join public.user_devices d on d.user_id = p.user_id
      where p.user_id = (select auth.uid())
        and p.role = 'employee'
        and p.active = true
        and d.status = 'approved'
    )
  )
);

grant select, insert on public.activity_logs to authenticated;
grant usage, select on sequence public.activity_logs_id_seq to authenticated;

create or replace function public.capture_financial_record_activity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_source_table text;
  v_local_id text;
  v_payload jsonb;
  v_broker_uuid uuid;
  v_actor_id uuid;
  v_actor_name text;
  v_operation text;
  v_event_time timestamptz := clock_timestamp();
  v_details text;
begin
  if tg_op = 'DELETE' then
    v_source_table := old.source_table;
    v_local_id := old.local_id;
    v_payload := old.payload;
    v_broker_uuid := old.broker_uuid;
    v_actor_id := coalesce((select auth.uid()), old.updated_by, old.created_by);
    v_operation := 'حذف';
  else
    if tg_op = 'UPDATE'
       and old.payload is not distinct from new.payload
       and old.deleted_at is not distinct from new.deleted_at
       and old.broker_uuid is not distinct from new.broker_uuid
       and old.broker_id is not distinct from new.broker_id
       and old.source_table is not distinct from new.source_table then
      return new;
    end if;
    v_source_table := new.source_table;
    v_local_id := new.local_id;
    v_payload := coalesce(new.payload, '{}'::jsonb);
    v_broker_uuid := new.broker_uuid;
    v_actor_id := coalesce((select auth.uid()), new.updated_by, new.created_by);
    if tg_op = 'INSERT' then
      v_operation := 'ثبت';
    elsif old.deleted_at is null and new.deleted_at is not null then
      v_operation := 'حذف';
    else
      v_operation := 'ویرایش';
    end if;
  end if;

  select coalesce(nullif(btrim(p.display_name), ''), nullif(split_part(coalesce(p.email,''), '@', 1), ''))
    into v_actor_name
  from public.user_profiles p
  where p.user_id = v_actor_id;

  v_actor_name := coalesce(
    nullif(v_actor_name, ''),
    nullif(v_payload->>'paid_by_name', ''),
    nullif(v_payload->>'cancelled_by_name', ''),
    nullif(v_payload->>'created_by_name', ''),
    'کاربر'
  );

  v_details := concat_ws(' • ',
    nullif(v_payload->>'name',''),
    nullif(v_payload->>'tracking_number',''),
    nullif(v_payload->>'category',''),
    nullif(v_payload->>'description',''),
    nullif(v_payload->>'note',''),
    nullif(v_payload->>'direction',''),
    case when v_payload ? 'amount' then v_payload->>'amount' end,
    nullif(v_payload->>'currency_code',''),
    nullif(v_payload->>'date','')
  );

  insert into public.activity_logs(
    source_table, local_id, operation, actor_user_id, actor_name,
    broker_uuid, details, record_payload, created_at
  ) values (
    v_source_table, v_local_id, v_operation, v_actor_id, v_actor_name,
    v_broker_uuid, coalesce(v_details,''), coalesce(v_payload,'{}'::jsonb), v_event_time
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.capture_financial_record_activity() from public, anon, authenticated;

create trigger trg_financial_record_activity
after insert or update or delete on public.financial_records
for each row execute function public.capture_financial_record_activity();

-- Existing records are backfilled with their known creation event and, where
-- available, their latest update or soft-delete event. Earlier snapshots cannot
-- be reconstructed from the current financial_records payload.
insert into public.activity_logs(
  source_table, local_id, operation, actor_user_id, actor_name,
  broker_uuid, details, record_payload, created_at
)
select
  fr.source_table, fr.local_id, 'ثبت', fr.created_by,
  coalesce(nullif(btrim(p.display_name), ''), nullif(split_part(coalesce(p.email,''), '@', 1), ''), 'کاربر'),
  fr.broker_uuid,
  concat_ws(' • ',
    nullif(fr.payload->>'name',''), nullif(fr.payload->>'tracking_number',''),
    nullif(fr.payload->>'category',''), nullif(fr.payload->>'description',''),
    nullif(fr.payload->>'note',''), nullif(fr.payload->>'direction',''),
    case when fr.payload ? 'amount' then fr.payload->>'amount' end,
    nullif(fr.payload->>'currency_code',''), nullif(fr.payload->>'date','')
  ),
  coalesce(fr.payload,'{}'::jsonb), fr.created_at
from public.financial_records fr
left join public.user_profiles p on p.user_id = fr.created_by;

insert into public.activity_logs(
  source_table, local_id, operation, actor_user_id, actor_name,
  broker_uuid, details, record_payload, created_at
)
select
  fr.source_table, fr.local_id,
  case when fr.deleted_at is not null then 'حذف' else 'ویرایش' end,
  fr.updated_by,
  coalesce(nullif(btrim(p.display_name), ''), nullif(split_part(coalesce(p.email,''), '@', 1), ''), 'کاربر'),
  fr.broker_uuid,
  concat_ws(' • ',
    nullif(fr.payload->>'name',''), nullif(fr.payload->>'tracking_number',''),
    nullif(fr.payload->>'category',''), nullif(fr.payload->>'description',''),
    nullif(fr.payload->>'note',''), nullif(fr.payload->>'direction',''),
    case when fr.payload ? 'amount' then fr.payload->>'amount' end,
    nullif(fr.payload->>'currency_code',''), nullif(fr.payload->>'date','')
  ),
  coalesce(fr.payload,'{}'::jsonb),
  case when fr.deleted_at is not null then fr.deleted_at else fr.updated_at end
from public.financial_records fr
left join public.user_profiles p on p.user_id = fr.updated_by
where fr.deleted_at is not null or fr.updated_at > fr.created_at + interval '1 second';
