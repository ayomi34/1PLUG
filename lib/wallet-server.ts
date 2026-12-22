// Server-side wallet ledger operations (Supabase live mode).
// These call the SECURITY DEFINER Postgres functions defined in
// supabase/schema.sql (vtu_credit_wallet / vtu_debit_wallet /
// vtu_complete_transaction / vtu_fail_and_refund) so balance changes and
// transaction rows are atomic and idempotent by reference — the same
// debit → vend → complete/refund flow as the source project's services.

import { supabaseAdmin, getUserFromRequest } from "./supabase";
import { isUuid } from "./site";

export async function creditWallet(
  userId: string,
  amountNaira: number,
  reference: string,
  description: string
): Promise<boolean> {
  const admin = supabaseAdmin();
  if (!admin || !isUuid(userId)) return false;
  const { error } = await admin.rpc("vtu_credit_wallet", {
    p_user_id: userId,
    p_amount: amountNaira,
    p_reference: reference,
    p_description: description,
  });
  if (error) console.error("[wallet] credit rpc failed:", error.message);
  return !error;
}

export interface DebitParams {
  userId: string;
  amount: number;
  reference: string;
  category: string;
  description: string;
  recipient: string;
  serviceId: string;
  variationCode?: string;
  meta?: Record<string, any>;
}

/** Returns { ok } or { ok:false, error } (e.g. insufficient balance). */
export async function debitWallet(p: DebitParams): Promise<{ ok: boolean; error?: string }> {
  const admin = supabaseAdmin();
  if (!admin) return { ok: false, error: "wallet_unavailable" };
  const { data, error } = await admin.rpc("vtu_debit_wallet", {
    p_user_id: p.userId,
    p_amount: p.amount,
    p_reference: p.reference,
    p_category: p.category,
    p_description: p.description,
    p_recipient: p.recipient,
    p_service_id: p.serviceId,
    p_variation_code: p.variationCode ?? null,
    p_meta: p.meta || {},
  });
  if (error) return { ok: false, error: error.message };
  if (data && (data as any).error) return { ok: false, error: String((data as any).error) };
  return { ok: true };
}

export async function completeTransaction(params: {
  reference: string;
  status: "completed" | "pending";
  description: string;
  token?: string;
  providerStatus: string;
  providerResponse: any;
}): Promise<void> {
  const admin = supabaseAdmin();
  if (!admin) return;
  const { error } = await admin.rpc("vtu_complete_transaction", {
    p_reference: params.reference,
    p_status: params.status,
    p_description: params.description,
    p_token: params.token ?? null,
    p_provider_status: params.providerStatus,
    p_provider_response: params.providerResponse,
  });
  if (error) console.error("[wallet] complete rpc failed:", error.message);
}

/** Mark a debited transaction failed and refund the wallet (idempotent). */
export async function failAndRefund(params: {
  reference: string;
  description: string;
  providerStatus: string;
  providerResponse: any;
}): Promise<void> {
  const admin = supabaseAdmin();
  if (!admin) return;
  const { error } = await admin.rpc("vtu_fail_and_refund", {
    p_reference: params.reference,
    p_description: params.description,
    p_provider_status: params.providerStatus,
    p_provider_response: params.providerResponse,
  });
  if (error) console.error("[wallet] refund rpc failed:", error.message);
}

export { getUserFromRequest };
