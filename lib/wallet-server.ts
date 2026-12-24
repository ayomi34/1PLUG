// Server-side wallet ledger operations (Supabase live mode).
// These call the SECURITY DEFINER Postgres functions defined in
// supabase/schema.sql (vtu_credit_wallet / vtu_debit_wallet /
// vtu_complete_transaction / vtu_fail_and_refund) so balance changes and
// transaction rows are atomic and idempotent by reference — the same
// debit → vend → complete/refund flow as the source project's services.

import { supabaseAdmin, getUserFromRequest } from "./supabase";
import { isUuid } from "./site";
import { sendDepositEmail } from "./email";

export interface CreditWalletOptions {
  /** Send the "deposit successful" receipt email (new credits only). */
  notifyDeposit?: boolean;
  /** Human-readable funding source shown on the receipt, e.g. "Paystack wallet funding". */
  depositSource?: string;
}

export async function creditWallet(
  userId: string,
  amountNaira: number,
  reference: string,
  description: string,
  opts?: CreditWalletOptions
): Promise<boolean> {
  const admin = supabaseAdmin();
  if (!admin || !isUuid(userId)) return false;
  const { data, error } = await admin.rpc("vtu_credit_wallet", {
    p_user_id: userId,
    p_amount: amountNaira,
    p_reference: reference,
    p_description: description,
  });
  if (error) {
    console.error("[wallet] credit rpc failed:", error.message);
    return false;
  }

  // Deposit receipt email — only when THIS call actually credited the
  // wallet. The RPC is idempotent by reference and returns
  // { already_credited: true } for the losing half of the
  // verify-vs-webhook race (and for every provider retry), so keying on
  // that guarantees exactly one receipt per deposit. Admin refunds call
  // without notifyDeposit and never trigger this. Mail failures are
  // swallowed inside sendDepositEmail — the credit already landed.
  const alreadyCredited = !!(data as any)?.already_credited;
  if (opts?.notifyDeposit && !alreadyCredited) {
    try {
      const { data: userData } = await admin.auth.admin.getUserById(userId);
      const authUser = userData?.user;
      const email = authUser?.email || "";
      let balanceNaira: number | null =
        data && typeof (data as any).balance !== "undefined" ? Number((data as any).balance) : null;
      if (balanceNaira == null || !Number.isFinite(balanceNaira)) {
        const { data: wallet } = await admin
          .from("wallets")
          .select("balance")
          .eq("user_id", userId)
          .maybeSingle();
        balanceNaira = wallet ? Number(wallet.balance) : null;
      }
      const meta = authUser?.user_metadata || {};
      const sourceLabel = opts.depositSource || description;
      const sent = await sendDepositEmail({
        to: email,
        name: String(meta.full_name || meta.name || ""),
        amountNaira,
        balanceNaira: balanceNaira != null && Number.isFinite(balanceNaira) ? balanceNaira : null,
        reference,
        source: sourceLabel,
      });
      // Admin -> Email log (best effort; never affects the credit).
      try {
        await admin.from("deposit_email_log").insert({
          user_id: userId,
          email,
          reference,
          amount: amountNaira,
          source: sourceLabel,
          status: sent ? "sent" : "failed",
          error: sent ? null : "SMTP send failed — see server logs",
        });
      } catch (e: any) {
        console.error("[wallet] deposit_email_log insert failed:", e?.message || e);
      }
    } catch (e: any) {
      console.error("[wallet] deposit receipt failed (credit already landed):", e?.message || e);
    }
  }
  return true;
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
