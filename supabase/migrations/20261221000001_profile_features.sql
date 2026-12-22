-- Profile features: KYC intake, transaction PIN (server-only), payout
-- accounts, API keys (server-only, hashed), and in-app support tickets.
create extension if not exists pgcrypto;

create table if not exists public.transaction_pins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pin_hash text not null,
  salt text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.transaction_pins enable row level security;
revoke all on table public.transaction_pins from anon, authenticated;

create table if not exists public.kyc_verifications (
  user_id uuid primary key references auth.users (id) on delete cascade,
  legal_name text not null,
  dob date not null,
  id_type text not null check (id_type in ('bvn', 'nin')),
  id_number text not null,
  id_last4 text not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz
);
alter table public.kyc_verifications enable row level security;
drop policy if exists "kyc: own row readable" on public.kyc_verifications;
create policy "kyc: own row readable" on public.kyc_verifications for select using (auth.uid() = user_id);
drop policy if exists "kyc: own pending insert" on public.kyc_verifications;
create policy "kyc: own pending insert" on public.kyc_verifications for insert with check (auth.uid() = user_id and status = 'pending');
drop policy if exists "kyc: own pending update" on public.kyc_verifications;
create policy "kyc: own pending update" on public.kyc_verifications for update using (auth.uid() = user_id and status in ('pending', 'rejected')) with check (auth.uid() = user_id and status = 'pending');

create table if not exists public.payout_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  bank_code text not null,
  bank_name text not null,
  account_number text not null check (account_number ~ '^[0-9]{10}$'),
  account_name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payout_accounts_user_idx on public.payout_accounts (user_id, created_at desc);
create unique index if not exists payout_accounts_one_default_idx on public.payout_accounts (user_id) where is_default;
alter table public.payout_accounts enable row level security;
drop policy if exists "payout: own rows readable" on public.payout_accounts;
create policy "payout: own rows readable" on public.payout_accounts for select using (auth.uid() = user_id);
drop policy if exists "payout: own rows insertable" on public.payout_accounts;
create policy "payout: own rows insertable" on public.payout_accounts for insert with check (auth.uid() = user_id);
drop policy if exists "payout: own rows updatable" on public.payout_accounts;
create policy "payout: own rows updatable" on public.payout_accounts for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "payout: own rows deletable" on public.payout_accounts;
create policy "payout: own rows deletable" on public.payout_accounts for delete using (auth.uid() = user_id);

create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  scopes text[] not null default array['wallet:read'],
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists api_keys_user_idx on public.api_keys (user_id, created_at desc);
alter table public.api_keys enable row level security;
revoke all on table public.api_keys from anon, authenticated;

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null default 'General',
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open', 'responded', 'closed')),
  admin_reply text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_tickets_user_idx on public.support_tickets (user_id, created_at desc);
alter table public.support_tickets enable row level security;
drop policy if exists "support: own rows readable" on public.support_tickets;
create policy "support: own rows readable" on public.support_tickets for select using (auth.uid() = user_id);
drop policy if exists "support: own rows insertable" on public.support_tickets;
create policy "support: own open rows insertable" on public.support_tickets for insert with check (auth.uid() = user_id and status = 'open');
