-- Blocked disposable-email signup attempts (in-app form blocks reported
-- via POST /api/signup-attempt). Direct-API attacks are stopped by the
-- reject_disposable_email trigger on auth.users but cannot be logged
-- here (the blocking exception rolls back any in-transaction log).

create table if not exists public.blocked_signup_attempts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  domain text not null default '',
  source text not null default 'signup_form',
  created_at timestamptz not null default now()
);

create index if not exists blocked_signup_attempts_created_idx
  on public.blocked_signup_attempts (created_at desc);

alter table public.blocked_signup_attempts enable row level security;
