-- Admin audit trail + login-attempt tracking for the admin panel RBAC build.
-- Both tables are written/read only via the server service role (RLS on, no
-- public policies) — the browser never touches them directly.

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_email text not null,
  actor_role text not null default '',
  action text not null,
  target text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_action_idx on public.admin_audit_logs (action);

create table if not exists public.admin_login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text not null default '',
  success boolean not null default false,
  ip text not null default '',
  user_agent text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists admin_login_attempts_created_idx on public.admin_login_attempts (created_at desc);
create index if not exists admin_login_attempts_email_idx on public.admin_login_attempts (email, created_at desc);

alter table public.admin_audit_logs enable row level security;
alter table public.admin_login_attempts enable row level security;
