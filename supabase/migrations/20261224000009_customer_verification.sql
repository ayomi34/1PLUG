-- =============================================================================
-- Premium customer verification badge system
-- Adds verification_status / verification_level / verified_at / verified_by /
-- verification_notes to public.profiles, backfilled from KYC outcomes.
--
-- Security: customers can read their own row and update non-verification
-- fields (existing RLS), but a BEFORE trigger forces the verification fields
-- back to their stored values for anon/authenticated writes — a customer can
-- never grant or upgrade their own verification via the API. Only the
-- service role (used by the admin APIs in lib/admin.ts-guarded routes) and
-- direct SQL can change them. Premium/elite are only ever set by admins.
-- =============================================================================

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
  for each row execute function public.protect_profile_verification_fields();
