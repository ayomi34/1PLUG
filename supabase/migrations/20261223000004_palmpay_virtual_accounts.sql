-- Dedicated PalmPay virtual account per 1PLUG user.
-- One row per user; account_reference is deterministic (PLUG-PALMPAY-<user uuid>)
-- so PalmPay pay-in notifications can be matched back to the wallet owner.
create table if not exists public.palmpay_virtual_accounts (
  user_id              uuid primary key references auth.users (id) on delete cascade,
  virtual_account_no   text unique,
  virtual_account_name text,
  bank_name            text not null default 'PalmPay',
  account_reference    text not null unique,
  identity_type        text check (identity_type in ('personal', 'personal_nin', 'company')),
  customer_name        text,
  email                text,
  status               text not null default 'Creating'
                         check (status in ('Creating', 'Enabled', 'Disabled', 'Deleted', 'Failed')),
  provider_response    jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

alter table public.palmpay_virtual_accounts enable row level security;

drop policy if exists "palmpay va: own row readable" on public.palmpay_virtual_accounts;
create policy "palmpay va: own row readable"
  on public.palmpay_virtual_accounts for select using (auth.uid() = user_id);
-- No client insert/update policies: rows are written only by server routes
-- using the service-role key after a signed PalmPay API call.
