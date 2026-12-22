-- Admin panel support: allow an 'admin_adjustment' transaction kind and a
-- safe signed wallet adjustment RPC (service-role only, called from
-- /api/admin/* after the admin-email allowlist check). Every adjustment
-- writes an immutable wallet_transactions row with a unique reference.

alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_kind_check;
alter table public.wallet_transactions
  add constraint wallet_transactions_kind_check
  check (kind in ('deposit', 'purchase', 'refund', 'admin_adjustment'));

create or replace function public.vtu_admin_adjust_wallet(
  p_user_id uuid, p_amount numeric, p_reference text, p_description text
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_balance numeric;
begin
  if p_amount is null or p_amount = 0 then
    return jsonb_build_object('ok', false, 'error', 'amount_zero');
  end if;

  if exists (select 1 from public.wallet_transactions where reference = p_reference) then
    select balance into v_balance from public.wallets where user_id = p_user_id;
    return jsonb_build_object('ok', true, 'already_applied', true, 'balance', coalesce(v_balance, 0));
  end if;

  insert into public.wallets (user_id, balance, currency)
  values (p_user_id, 0, 'NGN')
  on conflict (user_id) do nothing;

  if p_amount < 0 then
    update public.wallets
       set balance = balance + p_amount, updated_at = now()
     where user_id = p_user_id and balance >= -p_amount
     returning balance into v_balance;
    if v_balance is null then
      return jsonb_build_object('ok', false, 'error', 'insufficient_balance');
    end if;
  else
    update public.wallets
       set balance = balance + p_amount, updated_at = now()
     where user_id = p_user_id
     returning balance into v_balance;
  end if;

  insert into public.wallet_transactions
    (user_id, kind, category, amount, status, reference, description)
  values
    (p_user_id, 'admin_adjustment', 'wallet', abs(p_amount), 'completed', p_reference, p_description);

  return jsonb_build_object('ok', true, 'balance', v_balance);
end;
$$;

revoke all on function public.vtu_admin_adjust_wallet(uuid, numeric, text, text) from public;
grant execute on function public.vtu_admin_adjust_wallet(uuid, numeric, text, text) to service_role;
