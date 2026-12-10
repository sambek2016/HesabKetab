alter table public.activity_logs
 add column if not exists old_payload jsonb,
 add column if not exists new_payload jsonb;

create or replace function public.capture_financial_record_activity()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_source_table text;
  v_local_id text;
  v_payload jsonb;
  v_old_payload jsonb;
  v_new_payload jsonb;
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
    v_old_payload := old.payload;
    v_new_payload := null;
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
    v_old_payload := case when tg_op='UPDATE' then old.payload else null end;
    v_new_payload := new.payload;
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
    broker_uuid, details, record_payload, old_payload, new_payload, created_at
  ) values (
    v_source_table, v_local_id, v_operation, v_actor_id, v_actor_name,
    v_broker_uuid, coalesce(v_details,''), coalesce(v_payload,'{}'::jsonb),
    v_old_payload, v_new_payload, v_event_time
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;