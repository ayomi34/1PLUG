-- KYC MZ Telecoms identity verification: store the provider check that ran
-- alongside a submission (provider, outcome, when, sanitized record summary).
-- provider_status values: matched | mismatch | not_found | unavailable
alter table public.kyc_verifications
  add column if not exists provider text,
  add column if not exists provider_status text,
  add column if not exists provider_checked_at timestamptz,
  add column if not exists provider_response jsonb;
