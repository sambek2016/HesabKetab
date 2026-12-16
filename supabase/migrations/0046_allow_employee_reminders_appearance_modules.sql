alter table public.user_profiles
  drop constraint if exists user_profiles_allowed_modules_valid;

alter table public.user_profiles
  add constraint user_profiles_allowed_modules_valid
  check (
    allowed_modules <@ array[
      'exchange',
      'remittances',
      'parties',
      'customers',
      'brokers',
      'payments',
      'expenses',
      'reportCenter',
      'reports',
      'balance',
      'activity',
      'settings',
      'backup',
      'pinSettings',
      'support',
      'reminders',
      'appearance'
    ]::text[]
  );
