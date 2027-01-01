create or replace function public.guard_remittance_tracking_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_number text;
  v_numeric_suffix bigint;
begin
  -- A deleted remittance is a tombstone, not a new/edited remittance.
  -- Its financial payload is intentionally purged, so tracking_number may be absent.
  if new.source_table <> 'remittances' or new.deleted_at is not null then
    return new;
  end if;

  v_number := nullif(trim(new.payload->>'tracking_number'), '');
  if v_number is null then
    raise exception 'Remittance tracking number is required';
  end if;
  if new.broker_uuid is null then
    raise exception 'Canonical broker identity is required';
  end if;

  if tg_op = 'UPDATE'
     and new.broker_uuid is not distinct from old.broker_uuid
     and v_number is not distinct from nullif(trim(old.payload->>'tracking_number'), '') then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.broker_uuid::text || ':' || lower(v_number), 0));

  if exists (
    select 1
    from public.financial_records fr
    where fr.source_table = 'remittances'
      and fr.broker_uuid = new.broker_uuid
      and lower(trim(fr.payload->>'tracking_number')) = lower(v_number)
      and fr.deleted_at is null
      and fr.id is distinct from new.id
  ) then
    raise exception 'Tracking number already exists for this broker: %', v_number using errcode = '23505';
  end if;

  v_numeric_suffix := nullif(substring(v_number from '([0-9]+)$'), '')::bigint;
  if v_numeric_suffix is not null then
    insert into public.remittance_number_counters(broker_uuid, last_number)
    values (new.broker_uuid, v_numeric_suffix)
    on conflict (broker_uuid) do update
      set last_number = greatest(public.remittance_number_counters.last_number, excluded.last_number),
          updated_at = now();
  end if;

  return new;
end;
$function$;
