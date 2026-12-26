-- =============================================================================
-- Admin IP whitelisting + access logging (production-grade admin access control)
-- Service-role only: RLS enabled with NO client policies — the browser anon /
-- authenticated roles can never read or write these tables. All access goes
-- through server-side admin APIs using the service-role key.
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
