-- HesabKetab: device-scoped identity for records from multiple SQLite installs.
-- Safe to apply after 0002; existing records receive distinct device IDs.

alter table public.financial_records
  add column if not exists origin_device_id uuid not null default gen_random_uuid();

alter table public.financial_records
  drop constraint if exists financial_records_source_table_local_id_key;

create unique index if not exists financial_records_device_record_uidx
  on public.financial_records (source_table, local_id, origin_device_id);

create index if not exists financial_records_device_updated_idx
  on public.financial_records (origin_device_id, updated_at desc);

create or replace function public.set_financial_record_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists financial_records_updated_at on public.financial_records;
create trigger financial_records_updated_at
before update on public.financial_records
for each row execute function public.set_financial_record_updated_at();
