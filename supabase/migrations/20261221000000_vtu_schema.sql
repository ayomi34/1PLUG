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
     set status            = case when status = 'failed' then status else p_status end,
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

-- Service-role only (the Next.js API routes). Never grant these to anon/authenticated.
revoke all on function public.vtu_credit_wallet(uuid, numeric, text, text) from public;
revoke all on function public.vtu_debit_wallet(uuid, numeric, text, text, text, text, text, text, jsonb) from public;
revoke all on function public.vtu_complete_transaction(text, text, text, text, text, jsonb) from public;
revoke all on function public.vtu_fail_and_refund(text, text, text, jsonb) from public;
grant execute on function public.vtu_credit_wallet(uuid, numeric, text, text) to service_role;
grant execute on function public.vtu_debit_wallet(uuid, numeric, text, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.vtu_complete_transaction(text, text, text, text, text, jsonb) to service_role;
grant execute on function public.vtu_fail_and_refund(text, text, text, jsonb) to service_role;
