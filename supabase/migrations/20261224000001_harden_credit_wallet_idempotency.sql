-- Harden vtu_credit_wallet against the webhook+verify race:
-- wallet_transactions.reference already has a UNIQUE index
-- (wallet_transactions_reference_key), so a concurrent duplicate credit
-- fails on insert. Previously that error aborted the whole RPC (safe for
-- the balance, but the caller saw a failure). Now the balance update and
-- the transaction insert run in one sub-block: a unique_violation rolls
-- back BOTH (no double credit) and returns already_credited cleanly.
-- Semantics otherwise unchanged: credit is still atomic and idempotent
-- by reference, and the inserted row is status='completed'.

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

  begin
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
  exception when unique_violation then
    -- A concurrent webhook/verify call credited this reference first; the
    -- balance update above was rolled back with the failed insert.
    return jsonb_build_object('ok', true, 'already_credited', true);
  end;

  return jsonb_build_object('ok', true, 'balance', v_balance);
end;
$$;

revoke all on function public.vtu_credit_wallet(uuid, numeric, text, text) from public;
grant execute on function public.vtu_credit_wallet(uuid, numeric, text, text) to service_role;
