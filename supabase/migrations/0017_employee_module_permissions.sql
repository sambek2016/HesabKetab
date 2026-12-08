-- Per-employee section visibility. Existing employees keep all standard sections by default.
ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS allowed_modules text[] NOT NULL DEFAULT ARRAY[
 'exchange','remittances','parties','customers','brokers','payments','expenses',
 'reportCenter','reports','balance','activity','settings','backup','pinSettings','support'
]::text[];

ALTER TABLE public.user_profiles
ALTER COLUMN allowed_modules SET DEFAULT ARRAY[
 'exchange','remittances','parties','customers','brokers','payments','expenses',
 'reportCenter','reports','balance','activity','settings','backup','pinSettings','support'
]::text[];

ALTER TABLE public.user_profiles
ADD CONSTRAINT user_profiles_allowed_modules_valid
CHECK (allowed_modules <@ ARRAY[
 'exchange','remittances','parties','customers','brokers','payments','expenses',
 'reportCenter','reports','balance','activity','settings','backup','pinSettings','support'
]::text[])
NOT VALID;

ALTER TABLE public.user_profiles
VALIDATE CONSTRAINT user_profiles_allowed_modules_valid;
