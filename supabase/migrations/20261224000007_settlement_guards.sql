-- Consistency guards on transaction settlement (2026-12-24 audit).
--
-- Findings:
--  1) vtu_fail_and_refund only short-circuited 'failed' rows, so calling
--     it on a COMPLETED purchase re-credited the wallet AND flipped the
--     record to failed (double-spend: goods delivered + money back).
--     It must only ever refund purchases that are still pending.
--  2) vtu_complete_transaction preserved 'failed' rows but could move a
--     'completed' row back to 'pending'. Terminal states are now both
--     preserved.
-- Callers verified compatible: cron/admin recheck only touch pending
-- rows; admin "refund completed purchase" already uses a separate
-- audited credit and never calls vtu_fail_and_refund on completed rows.

create or replace function public.vtu_complete_transaction(
  p_reference text, p_status text, p_description text, p_token text,
  p_provider_status text, p_provider_response jsonb
) returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  -- Terminal states (failed/completed) are never overwritten: a late or
  -- duplicated provider callback can neither resurrect a refunded row
  -- nor un-complete a delivered one.
  update public.wallet_transactions
     set status            = case when status in ('failed', 'completed') then status else p_status end,
         description       = coalesce(p_description, description),
         token             = coalesce(p_token, token),
         provider_status   = coalesce(p_provider_status, provider_status),
         provider_response = coalesce(p_provider_response, provider_response)
   where reference = p_reference;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.vtu_fail_and_refund(
  p_reference text, p_description text, p_provider_status text, p_provider_response jsonb
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid;
  v_amount numeric;
  v_status text;
begin
  select user_id, amount, status into v_user, v_amount, v_status
    from public.wallet_transactions
   where reference = p_reference
   for update;

  if not found or v_status = 'failed' then
    return jsonb_build_object('ok', true, 'already_refunded', true);
  end if;

  -- A completed purchase must NEVER be refunded by this path (goods were
  -- delivered). Admin refunds of completed purchases use the separate
  -- audited credit flow and keep the original record completed.
  if v_status = 'completed' then
    return jsonb_build_object('ok', true, 'already_completed', true);
  end if;

  update public.wallet_transactions
     set status            = 'failed',
         description       = coalesce(p_description, description),
         provider_status   = coalesce(p_provider_status, provider_status),
         provider_response = coalesce(p_provider_response, provider_response)
   where reference = p_reference;

  update public.wallets
     set balance = balance + v_amount, updated_at = now()
   where user_id = v_user;

  return jsonb_build_object('ok', true, 'refunded', v_amount);
end;
$$;

revoke all on function public.vtu_complete_transaction(text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.vtu_fail_and_refund(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.vtu_complete_transaction(text, text, text, text, text, jsonb) to service_role;
grant execute on function public.vtu_fail_and_refund(text, text, text, jsonb) to service_role;
