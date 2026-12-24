-- PayMe: instant wallet-to-wallet transfer by 8-digit user_code.
-- Atomic + idempotent by reference (same conventions as vtu_debit_wallet):
-- the payer debit and payee credit land together or not at all, and a
-- duplicate reference is a no-op returning { ok: true, duplicate: true }.
-- Called only from the server (service_role) after PIN verification.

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
  if p_payer = p_payee then
    return jsonb_build_object('ok', false, 'error', 'self_transfer');
  end if;

  if exists (select 1 from public.wallet_transactions where reference = p_reference) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into public.wallets (user_id, balance, currency)
  values (p_payer, 0, 'NGN'), (p_payee, 0, 'NGN')
  on conflict (user_id) do nothing;

  -- Lock both wallet rows in a consistent order to avoid deadlocks.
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

revoke all on function public.vtu_payme_transfer(uuid, uuid, numeric, text, text, text, text, text, jsonb) from public;
grant execute on function public.vtu_payme_transfer(uuid, uuid, numeric, text, text, text, text, text, jsonb) to service_role;

-- Widen the ledger kind constraint for the two PayMe row kinds.
alter table public.wallet_transactions
  drop constraint wallet_transactions_kind_check,
  add constraint wallet_transactions_kind_check
  check (kind in ('deposit', 'purchase', 'refund', 'admin_adjustment', 'payme_out', 'payme_in'));
