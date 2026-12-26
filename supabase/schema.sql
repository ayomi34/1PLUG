-- =============================================================================
-- NovaVTU — Supabase schema (Auth + Postgres wallet ledger)
-- Run this ONCE in a NEW, dedicated Supabase project:
--   Supabase Dashboard → SQL Editor → New query → paste → Run
-- It is safe to re-run (IF NOT EXISTS / CREATE OR REPLACE).
--
-- Design mirrors the source Django project (wallet + transactions apps):
--   profiles / wallets / wallet_transactions, plus Postgres functions that
--   make the debit → vend → complete-or-refund flow atomic & idempotent —
--   the role Django's select_for_update() locks played in the original.
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text,
  email      text,
  phone      text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ wallets
create table if not exists public.wallets (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  balance    numeric(14, 2) not null default 0 check (balance >= 0),
  currency   text not null default 'NGN',
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------- wallet_transactions
create table if not exists public.wallet_transactions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  kind              text not null check (kind in ('deposit', 'purchase', 'refund')),
  category          text,                       -- airtime|data|cable|electricity|exam|wallet
  amount            numeric(14, 2) not null check (amount > 0),
  status            text not null default 'pending'
                      check (status in ('pending', 'completed', 'failed')),
  reference         text not null unique,      -- idempotency key (our ref = VTPass request_id)
  description       text,
  recipient         text,                      -- phone / IUC / meter number
  service_id        text,                      -- VTPass serviceID (mtn-data, ikeja-electric…)
  variation_code    text,
  token             text,                      -- electricity token / exam PIN
  provider_status   text,
  provider_response jsonb,
  meta              jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now()
);

create index if not exists wallet_transactions_user_created_idx
  on public.wallet_transactions (user_id, created_at desc);

-- ------------------------------------------------------------ row security
alter table public.profiles            enable row level security;
alter table public.wallets             enable row level security;
alter table public.wallet_transactions enable row level security;

drop policy if exists "profiles: own row readable" on public.profiles;
create policy "profiles: own row readable"
  on public.profiles for select using (auth.uid() = id);
drop policy if exists "profiles: own row updatable" on public.profiles;
create policy "profiles: own row updatable"
  on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "wallets: own row readable" on public.wallets;
create policy "wallets: own row readable"
  on public.wallets for select using (auth.uid() = user_id);

drop policy if exists "transactions: own rows readable" on public.wallet_transactions;
create policy "transactions: own rows readable"
  on public.wallet_transactions for select using (auth.uid() = user_id);
-- No INSERT/UPDATE policies for clients: all money movement goes through the
-- SECURITY DEFINER functions below, called only with the service-role key.

-- --------------------------------------------- auto-create profile + wallet
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'phone', '')
  )
  on conflict (id) do nothing;

  insert into public.wallets (user_id, balance, currency)
  values (new.id, 0, 'NGN')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------- credit (funding)
-- Idempotent by reference: a Paystack verify + webhook double-fire credits once.
create or replace function public.vtu_credit_wallet(
  p_user_id uuid, p_amount numeric, p_reference text, p_description text
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_balance numeric;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;

  if exists (select 1 from public.wallet_transactions where reference = p_reference) then
    return jsonb_build_object('ok', true, 'already_credited', true);
  end if;

  insert into public.wallets (user_id, balance, currency)
  values (p_user_id, 0, 'NGN')
  on conflict (user_id) do nothing;

  update public.wallets
     set balance = balance + p_amount, updated_at = now()
   where user_id = p_user_id
  returning balance into v_balance;

  insert into public.wallet_transactions
    (user_id, kind, category, amount, status, reference, description)
  values
    (p_user_id, 'deposit', 'wallet', p_amount, 'completed', p_reference, p_description);

  return jsonb_build_object('ok', true, 'balance', v_balance);
end;
$$;

-- ------------------------------------------------------------ debit (buy)
-- Locks the wallet row, checks funds, debits, writes a PENDING transaction.
-- The API route then vends with VTPass and completes or refunds.
create or replace function public.vtu_debit_wallet(
  p_user_id uuid, p_amount numeric, p_reference text, p_category text,
  p_description text, p_recipient text, p_service_id text,
  p_variation_code text, p_meta jsonb
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_balance numeric;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;

  if exists (select 1 from public.wallet_transactions where reference = p_reference) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into public.wallets (user_id, balance, currency)
  values (p_user_id, 0, 'NGN')
  on conflict (user_id) do nothing;

  select balance into v_balance
    from public.wallets
   where user_id = p_user_id
   for update;

  if v_balance < p_amount then
    return jsonb_build_object('ok', false, 'error', 'insufficient_balance', 'balance', v_balance);
  end if;

  update public.wallets
     set balance = balance - p_amount, updated_at = now()
   where user_id = p_user_id;

  insert into public.wallet_transactions
    (user_id, kind, category, amount, status, reference, description,
     recipient, service_id, variation_code, meta)
  values
    (p_user_id, 'purchase', p_category, p_amount, 'pending', p_reference,
     p_description, p_recipient, p_service_id, p_variation_code,
     coalesce(p_meta, '{}'::jsonb));

  return jsonb_build_object('ok', true, 'balance', v_balance - p_amount);
end;
$$;

-- ------------------------------------------------- complete (vend success)
create or replace function public.vtu_complete_transaction(
  p_reference text, p_status text, p_description text, p_token text,
  p_provider_status text, p_provider_response jsonb
) returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  update public.wallet_transactions
     set status            = case when status in ('failed', 'completed') then status else p_status end,
         description       = coalesce(p_description, description),
         token             = coalesce(p_token, token),
         provider_status   = coalesce(p_provider_status, provider_status),
         provider_response = coalesce(p_provider_response, provider_response)
   where reference = p_reference;
  return jsonb_build_object('ok', true);
end;
$$;

-- ------------------------------------------- fail + refund (vend failure)
-- Idempotent: refunding an already-failed transaction is a no-op.
create or replace function public.vtu_fail_and_refund(
  p_reference text, p_description text, p_provider_status text, p_provider_response jsonb
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid;
  v_amount numeric;
  v_status text;
begin
  select user_id, amount, status into v_user, v_amount, v_status
    from public.wallet_transactions
   where reference = p_reference
   for update;

  if not found or v_status = 'failed' then
    return jsonb_build_object('ok', true, 'already_refunded', true);
  end if;

  -- Completed purchases are never refunded here (delivered goods); admin
  -- refunds of completed rows use the separate audited credit flow.
  if v_status = 'completed' then
    return jsonb_build_object('ok', true, 'already_completed', true);
  end if;

  update public.wallet_transactions
     set status            = 'failed',
         description       = coalesce(p_description, description),
         provider_status   = coalesce(p_provider_status, provider_status),
         provider_response = coalesce(p_provider_response, provider_response)
   where reference = p_reference;

  update public.wallets
     set balance = balance + v_amount, updated_at = now()
   where user_id = v_user;

  return jsonb_build_object('ok', true, 'refunded', v_amount);
end;
$$;

-- Service-role ONLY (the Next.js API routes). Supabase default privileges
-- auto-grant EXECUTE to anon/authenticated on new public functions, so
-- revoking PUBLIC alone is not enough — revoke all three roles explicitly
-- (migration 20261224000006 also locks vtu_payme_transfer,
-- vtu_admin_adjust_wallet, rate_limit_hit and the trigger functions, and
-- removes the default-privilege auto-grant).
revoke all on function public.vtu_credit_wallet(uuid, numeric, text, text) from public, anon, authenticated;
revoke all on function public.vtu_debit_wallet(uuid, numeric, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.vtu_complete_transaction(text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.vtu_fail_and_refund(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.vtu_credit_wallet(uuid, numeric, text, text) to service_role;
grant execute on function public.vtu_debit_wallet(uuid, numeric, text, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.vtu_complete_transaction(text, text, text, text, text, jsonb) to service_role;
grant execute on function public.vtu_fail_and_refund(text, text, text, jsonb) to service_role;

-- ---------------------------------------------------------------- profile features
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

-- Admin IP whitelisting (20261224000008)
-- =============================================================================

create table if not exists public.admin_ip_whitelist (
  id         uuid primary key default gen_random_uuid(),
  ip_address inet not null unique,
  label      text not null default '',
  is_active  boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists admin_ip_whitelist_active_idx
  on public.admin_ip_whitelist (is_active);

create table if not exists public.admin_ip_access_logs (
  id            uuid primary key default gen_random_uuid(),
  ip_address    inet,
  user_id       uuid references auth.users (id) on delete set null,
  route         text not null default '',
  access_status text not null check (access_status in ('allowed', 'blocked')),
  reason        text not null default '',
  user_agent    text,
  created_at    timestamptz not null default now()
);

create index if not exists admin_ip_access_logs_created_idx
  on public.admin_ip_access_logs (created_at desc);
create index if not exists admin_ip_access_logs_ip_idx
  on public.admin_ip_access_logs (ip_address);

alter table public.admin_ip_whitelist    enable row level security;
alter table public.admin_ip_access_logs  enable row level security;

comment on table public.admin_ip_whitelist is 'Approved admin IP addresses / CIDR ranges. Service-role only.';
comment on table public.admin_ip_access_logs is 'Audited admin-route access attempts (allowed/blocked). Service-role only.';

-- Customer verification badge fields (20261224000009)
alter table public.profiles
  add column if not exists verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'pending', 'verified', 'rejected', 'suspended')),
  add column if not exists verification_level text not null default 'none'
    check (verification_level in ('none', 'standard', 'premium', 'elite')),
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid references auth.users (id) on delete set null,
  add column if not exists verification_notes text not null default '';

create index if not exists profiles_verification_status_idx
  on public.profiles (verification_status);
create index if not exists profiles_verification_level_idx
  on public.profiles (verification_level)
  where verification_level <> 'none';

comment on column public.profiles.verification_status is 'unverified|pending|verified|rejected|suspended — admin/KYC managed only';
comment on column public.profiles.verification_level is 'none|standard|premium|elite — badge level, admin managed only';
comment on column public.profiles.verified_at is 'When verification was approved (badge shows only while status=verified)';
comment on column public.profiles.verified_by is 'Admin user id who approved (null = approved via KYC flow)';
comment on column public.profiles.verification_notes is 'Internal admin notes on verification (never shown to the customer)';

-- Backfill from existing KYC outcomes (existing verified customers keep their
-- badge at Standard level; nobody is auto-upgraded to premium/elite).
update public.profiles p
set verification_status = 'verified',
    verification_level = 'standard',
    verified_at = coalesce(k.reviewed_at, k.updated_at, k.created_at)
from public.kyc_verifications k
where k.user_id = p.id and k.status = 'verified'
  and p.verification_status = 'unverified' and p.verification_level = 'none';

update public.profiles p
set verification_status = 'pending'
from public.kyc_verifications k
where k.user_id = p.id and k.status = 'pending'
  and p.verification_status = 'unverified';

update public.profiles p
set verification_status = 'rejected'
from public.kyc_verifications k
where k.user_id = p.id and k.status = 'rejected'
  and p.verification_status = 'unverified';

-- ---------------------------------------------------------------------------
-- Self-escalation guard: anon/authenticated writes can never change the
-- verification fields (values are forced back to the stored ones). The
-- service-role key (admin APIs) and direct SQL remain able to manage them.
-- ---------------------------------------------------------------------------
create or replace function public.protect_profile_verification_fields()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(auth.role(), '') in ('authenticated', 'anon') then
      new.verification_status := 'unverified';
      new.verification_level := 'none';
      new.verified_at := null;
      new.verified_by := null;
      new.verification_notes := '';
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if coalesce(auth.role(), '') in ('authenticated', 'anon') then
      new.verification_status := old.verification_status;
      new.verification_level := old.verification_level;
      new.verified_at := old.verified_at;
      new.verified_by := old.verified_by;
      new.verification_notes := old.verification_notes;
    end if;
    return new;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_verification_fields on public.profiles;
create trigger protect_profile_verification_fields
  before insert or update on public.profiles
  for each row execute function public.protect_profile_verification_fields();-- Home page banner uploads: public Storage bucket for dashboard ad slides.
-- Banner list itself lives in app_settings['home_banners'] (JSONB), managed
-- from Admin -> Website Management -> Home Banners. No schema change needed.
INSERT INTO storage.buckets (id, name, public)
VALUES ('banners', 'banners', true)
ON CONFLICT (id) DO NOTHING;


-- Paystack DVA (migration 20261226000011)
-- Paystack Dedicated Virtual Accounts (DVA)
-- virtual_accounts: one persistent Paystack DVA per customer (per provider).
-- payment_transactions: idempotent ledger of provider payments (webhook
-- credits). Wallet money movement itself stays in wallet_transactions via
-- the existing vtu_credit_wallet RPC — this table never moves balances.
-- Writes happen only through the service role (webhooks/API routes);
-- clients may read only their own rows (RLS below, no insert/update policies).

create table if not exists public.virtual_accounts (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references auth.users (id) on delete cascade,
  provider                text not null default 'paystack',
  provider_customer_code  text,
  provider_customer_id    text,
  provider_account_id     text,
  account_number          text,
  account_name            text,
  bank_name               text,
  bank_id                 text,
  bank_slug               text,
  currency                text not null default 'NGN',
  status                  text not null default 'creating'
                            check (status in ('creating', 'active', 'failed', 'inactive')),
  allocation_error        text,
  allocated_at            timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

-- One DVA record per customer per provider; one provider account per record.
create unique index if not exists virtual_accounts_user_provider_uidx
  on public.virtual_accounts (user_id, provider);
create unique index if not exists virtual_accounts_provider_account_uidx
  on public.virtual_accounts (provider, provider_account_id)
  where provider_account_id is not null;
create index if not exists virtual_accounts_customer_code_idx
  on public.virtual_accounts (provider, provider_customer_code)
  where provider_customer_code is not null;
create index if not exists virtual_accounts_account_number_idx
  on public.virtual_accounts (provider, account_number)
  where account_number is not null;

create table if not exists public.payment_transactions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid references auth.users (id) on delete set null,
  provider          text not null default 'paystack',
  external_reference text not null,
  amount            numeric(14, 2) not null default 0 check (amount >= 0),
  currency          text not null default 'NGN',
  payment_channel   text,
  status            text not null default 'pending'
                      check (status in ('pending', 'processing', 'completed', 'failed')),
  webhook_event_id  text,
  paid_at           timestamptz,
  failure_reason    text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Idempotency: the same provider transaction can only ever be recorded once.
create unique index if not exists payment_transactions_provider_ref_uidx
  on public.payment_transactions (provider, external_reference);
create index if not exists payment_transactions_user_created_idx
  on public.payment_transactions (user_id, created_at desc);
create index if not exists payment_transactions_status_idx
  on public.payment_transactions (provider, status, created_at desc);

alter table public.virtual_accounts     enable row level security;
alter table public.payment_transactions enable row level security;

drop policy if exists "virtual accounts: own row readable" on public.virtual_accounts;
create policy "virtual accounts: own row readable"
  on public.virtual_accounts for select using (auth.uid() = user_id);

drop policy if exists "payment transactions: own rows readable" on public.payment_transactions;
create policy "payment transactions: own rows readable"
  on public.payment_transactions for select using (auth.uid() = user_id);
-- No INSERT/UPDATE policies for clients: allocation and webhook processing
-- run server-side with the service role key only.
