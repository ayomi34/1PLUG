-- MZ auto top-up: queue rows for customer wallet fundings that should be
-- transferred (via Paystack) into the owner's MZ Telecoms reserved account,
-- plus a tiny settings store (e.g. the Paystack transfer recipient code).
create table if not exists public.mz_topups (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid,
  amount numeric not null,
  status text not null default 'pending',
  transfer_reference text,
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mz_topups_status_created_idx on public.mz_topups (status, created_at);

create table if not exists public.app_settings (
  key text primary key,
  value text,
  updated_at timestamptz not null default now()
);

alter table public.mz_topups enable row level security;
alter table public.app_settings enable row level security;
revoke all on public.mz_topups from public, anon, authenticated;
revoke all on public.app_settings from public, anon, authenticated;
