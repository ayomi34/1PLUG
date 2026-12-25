-- CRITICAL: RPC EXECUTE lockdown + amount guards (2026-12-24 audit).
--
-- Finding: Supabase default privileges grant EXECUTE on new public
-- functions to anon + authenticated, so the original
--   revoke ... from public; grant ... to service_role;
-- statements were insufficient — anon (whose key ships in every client
-- bundle) could call vtu_credit_wallet / vtu_payme_transfer /
-- vtu_admin_adjust_wallet directly via PostgREST RPC and mint/move money
-- with no session and no PIN. Confirmed exploitable with the anon key,
-- then closed. This migration records the fix:
--   1) REVOKE EXECUTE from PUBLIC, anon, authenticated on every public
--      function; EXECUTE only for service_role (server-side callers).
--   2) Amount guards (p_amount > 0) in the money-moving RPCs.
--   3) ALTER DEFAULT PRIVILEGES so future functions are not auto-granted.

-- ------------------------------------------------------------ 1) ACLs
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.reject_disposable_email() from public, anon, authenticated;
revoke all on function public.support_ticket_rate_guard() from public, anon, authenticated;
revoke all on function public.rate_limit_hit(text, int, int) from public, anon, authenticated;
revoke all on function public.vtu_admin_adjust_wallet(uuid, numeric, text, text) from public, anon, authenticated;
revoke all on function public.vtu_complete_transaction(text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.vtu_credit_wallet(uuid, numeric, text, text) from public, anon, authenticated;
revoke all on function public.vtu_debit_wallet(uuid, numeric, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.vtu_fail_and_refund(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.vtu_payme_transfer(uuid, uuid, numeric, text, text, text, text, text, jsonb) from public, anon, authenticated;

grant execute on function public.rate_limit_hit(text, int, int) to service_role;
grant execute on function public.vtu_admin_adjust_wallet(uuid, numeric, text, text) to service_role;
grant execute on function public.vtu_complete_transaction(text, text, text, text, text, jsonb) to service_role;
grant execute on function public.vtu_credit_wallet(uuid, numeric, text, text) to service_role;
grant execute on function public.vtu_debit_wallet(uuid, numeric, text, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.vtu_fail_and_refund(text, text, text, jsonb) to service_role;
grant execute on function public.vtu_payme_transfer(uuid, uuid, numeric, text, text, text, text, text, jsonb) to service_role;

-- ------------------------------------------- 2) amount guards (bodies
-- identical to schema.sql / migration 04, plus a p_amount > 0 check)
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

create or replace function public.vtu_payme_transfer(
  p_payer uuid, p_payee uuid, p_amount numeric, p_reference text,
  p_payer_description text, p_payee_description text,
  p_payer_recipient text, p_payee_recipient text, p_meta jsonb
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_balance numeric;
  v_payee_balance numeric;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;

  if p_payer = p_payee then
    return jsonb_build_object('ok', false, 'error', 'self_transfer');
  end if;

  if exists (select 1 from public.wallet_transactions where reference = p_reference) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into public.wallets (user_id, balance, currency)
  values (p_payer, 0, 'NGN'), (p_payee, 0, 'NGN')
  on conflict (user_id) do nothing;

  perform 1 from public.wallets where user_id = least(p_payer, p_payee) for update;
  perform 1 from public.wallets where user_id = greatest(p_payer, p_payee) for update;

  select balance into v_balance
    from public.wallets
   where user_id = p_payer;

  if v_balance is null or v_balance < p_amount then
    return jsonb_build_object('ok', false, 'error', 'insufficient_balance', 'balance', coalesce(v_balance, 0));
  end if;

  update public.wallets
     set balance = balance - p_amount, updated_at = now()
   where user_id = p_payer;

  update public.wallets
     set balance = balance + p_amount, updated_at = now()
   where user_id = p_payee
  returning balance into v_payee_balance;

  insert into public.wallet_transactions
    (user_id, kind, category, amount, status, reference, description, recipient, service_id, meta)
  values
    (p_payer, 'payme_out', 'payme', p_amount, 'completed', p_reference,
     p_payer_description, p_payer_recipient, 'payme', coalesce(p_meta, '{}'::jsonb));

  insert into public.wallet_transactions
    (user_id, kind, category, amount, status, reference, description, recipient, service_id, meta)
  values
    (p_payee, 'payme_in', 'payme', p_amount, 'completed', p_reference || '-IN',
     p_payee_description, p_payee_recipient, 'payme', coalesce(p_meta, '{}'::jsonb));

  return jsonb_build_object('ok', true, 'balance', v_balance - p_amount, 'payee_balance', v_payee_balance);
end;
$$;

revoke all on function public.vtu_credit_wallet(uuid, numeric, text, text) from public, anon, authenticated;
revoke all on function public.vtu_debit_wallet(uuid, numeric, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.vtu_payme_transfer(uuid, uuid, numeric, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.vtu_credit_wallet(uuid, numeric, text, text) to service_role;
grant execute on function public.vtu_debit_wallet(uuid, numeric, text, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.vtu_payme_transfer(uuid, uuid, numeric, text, text, text, text, text, jsonb) to service_role;

-- --------------------------------------- 3) stop the auto-grant recurring
alter default privileges in schema public revoke execute on functions from anon, authenticated;
