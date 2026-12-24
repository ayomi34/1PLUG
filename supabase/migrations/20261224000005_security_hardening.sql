-- Security hardening (2026-12-24):
-- 1) profiles: column-level UPDATE privileges for authenticated users
--    (full_name, phone ONLY) so the PostgREST surface can never rewrite
--    user_code / referred_by / email / id on a profile row. RLS policies
--    ("own row updatable") still apply on top of the privilege.
-- 2) rate_events + rate_limit_hit(): DB-backed rate limiting shared across
--    serverless instances (see lib/rate-limit.ts). Service-role only.
-- 3) support_tickets flood guard: max 10 ticket opens per user per hour.

-- ---------------------------------------------------------- 1) profiles
revoke update on public.profiles from anon, authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- ------------------------------------------------- 2) rate limiting
create table if not exists public.rate_events (
  id bigint generated always as identity primary key,
  key text not null,
  created_at timestamptz not null default now()
);
create index if not exists rate_events_key_created_idx
  on public.rate_events (key, created_at);

alter table public.rate_events enable row level security;
revoke all on public.rate_events from public, anon, authenticated;

create or replace function public.rate_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  n int;
begin
  insert into public.rate_events (key) values (p_key);
  delete from public.rate_events
   where key = p_key
     and created_at < now() - make_interval(secs => p_window_seconds);
  delete from public.rate_events where created_at < now() - interval '1 day';
  select count(*) into n
    from public.rate_events
   where key = p_key
     and created_at >= now() - make_interval(secs => p_window_seconds);
  return n > p_limit;
end;
$$;

revoke all on function public.rate_limit_hit(text, int, int) from public;
grant execute on function public.rate_limit_hit(text, int, int) to service_role;

-- ------------------------------------------- 3) support ticket flood guard
create or replace function public.support_ticket_rate_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  n int;
begin
  select count(*) into n
    from public.support_tickets
   where user_id = new.user_id
     and created_at >= now() - interval '1 hour';
  if n >= 10 then
    raise exception 'rate_limited' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists support_ticket_rate_guard on public.support_tickets;
create trigger support_ticket_rate_guard
  before insert on public.support_tickets
  for each row execute function public.support_ticket_rate_guard();

revoke all on function public.support_ticket_rate_guard() from public;
