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
