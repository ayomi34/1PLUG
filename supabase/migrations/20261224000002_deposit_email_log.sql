-- Deposit receipt email log: one row per deposit-receipt send attempt
-- (new wallet credits only; duplicate/idempotent credits don't log).
-- Powers Admin -> Email (sent/failed visibility + resend). Service-role
-- only: RLS enabled with no policies.

create table if not exists public.deposit_email_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  email text not null default '',
  reference text not null,
  amount numeric not null default 0,
  source text not null default '',
  status text not null check (status in ('sent', 'failed')),
  error text,
  created_at timestamptz not null default now()
);

create index if not exists deposit_email_log_created_idx
  on public.deposit_email_log (created_at desc);
create index if not exists deposit_email_log_reference_idx
  on public.deposit_email_log (reference);

alter table public.deposit_email_log enable row level security;

-- Referral lookups in Admin user detail (profiles.referred_by).
create index if not exists profiles_referred_by_idx
  on public.profiles (referred_by);
