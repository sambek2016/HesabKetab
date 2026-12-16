create index if not exists idx_daily_cash_closings_created_by
  on public.daily_cash_closings(created_by);

create index if not exists idx_daily_cash_openings_broker_uuid
  on public.daily_cash_openings(broker_uuid);

create index if not exists idx_daily_cash_openings_created_by
  on public.daily_cash_openings(created_by);
