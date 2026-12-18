-- Per-broker remittance numbering.
create table if not exists public.remittance_number_counters (
 broker_uuid uuid primary key references public.broker_accounts(id) on delete cascade,
 last_number bigint not null default 0,
 updated_at timestamptz not null default now()
);
alter table public.remittance_number_counters enable row level security;
revoke all on public.remittance_number_counters from anon, authenticated;

create or replace function public.reserve_remittance_number(p_broker_uuid uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_next bigint;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_broker_uuid is null or not exists(select 1 from public.broker_accounts b where b.id=p_broker_uuid and b.active=true) then
   raise exception 'Broker identity is invalid or inactive';
 end if;
 insert into public.remittance_number_counters(broker_uuid,last_number)
 select p_broker_uuid, coalesce(max((substring(trim(fr.payload->>'tracking_number') from '([0-9]+)$'))::bigint),0)
 from public.financial_records fr
 where fr.source_table='remittances' and fr.broker_uuid=p_broker_uuid and fr.deleted_at is null
 on conflict (broker_uuid) do nothing;
 update public.remittance_number_counters set last_number=last_number+1,updated_at=now()
 where broker_uuid=p_broker_uuid returning last_number into v_next;
 return v_next::text;
end; $$;
revoke all on function public.reserve_remittance_number(uuid) from public, anon;
grant execute on function public.reserve_remittance_number(uuid) to authenticated;

create or replace function public.guard_remittance_tracking_number()
returns trigger language plpgsql set search_path='' as $$
declare v_number text; v_numeric_suffix bigint;
begin
 if new.source_table <> 'remittances' then return new; end if;
 v_number:=nullif(trim(new.payload->>'tracking_number'),'');
 if v_number is null then raise exception 'Remittance tracking number is required'; end if;
 if new.broker_uuid is null then raise exception 'Canonical broker identity is required'; end if;
 if tg_op='UPDATE' and new.broker_uuid is not distinct from old.broker_uuid
    and v_number is not distinct from nullif(trim(old.payload->>'tracking_number'),'') then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.broker_uuid::text||':'||lower(v_number),0));
 if exists(select 1 from public.financial_records fr where fr.source_table='remittances'
   and fr.broker_uuid=new.broker_uuid and lower(trim(fr.payload->>'tracking_number'))=lower(v_number)
   and fr.deleted_at is null and fr.id is distinct from new.id) then
   raise exception 'Tracking number already exists for this broker: %',v_number using errcode='23505';
 end if;
 v_numeric_suffix:=nullif(substring(v_number from '([0-9]+)$'),'')::bigint;
 if v_numeric_suffix is not null then
  insert into public.remittance_number_counters(broker_uuid,last_number)
  values(new.broker_uuid,v_numeric_suffix)
  on conflict(broker_uuid) do update
  set last_number=greatest(public.remittance_number_counters.last_number,excluded.last_number),updated_at=now();
 end if;
 return new;
end; $$;
drop trigger if exists trg_remittance_tracking_number_unique on public.financial_records;
create trigger trg_remittance_tracking_number_unique before insert or update of source_table,broker_uuid,payload
on public.financial_records for each row execute function public.guard_remittance_tracking_number();
