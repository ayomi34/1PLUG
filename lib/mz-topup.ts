// MZ auto top-up (SERVER ONLY).
//
// Flow (purchase-based): a customer funds their OnePlug wallet via Paystack
// and that money stays in the owner's Paystack balance. The owner seeds the
// MZ float once (manually); completed MZ purchases deduct from that float.
// Each completed MZ purchase queues ONLY MZ's exact charge (amountCharged
// when available, otherwise the customer price) for replenishment. The cron
// job (/api/cron/recheck, every 10 min) batches those queued purchase
// charges and transfers the total from the Paystack balance to the owner's
// MZ Telecoms reserved bank account (Sterling/Wema/Fidelity/Moniepoint from
// MZ GET /user/), restoring the MZ float. Unspent customer wallet money is
// NOT moved to MZ.
//
// Gated OFF unless MZ_AUTO_TOPUP=1 AND MZ + Paystack are both configured.
// Default minimum is ₦0: a single purchase's charge is transferred as soon
// as it is queued (immediate after-response attempt, cron as backstop), so
// one ₦200 purchase never waits for volume to reach ₦1,000. Set
// MZ_TOPUP_MIN_NGN=1000 to batch transfers and save per-transfer fees, at
// the cost of slower float replenishment (customer delivery itself is
// never delayed while the MZ float covers the purchase). Failed transfers
// stay queued and are retried by the next cron run.
import { supabaseAdmin } from "@/lib/supabase";
import { paystackLive, paystackCreateTransferRecipient, paystackCreateTransfer } from "@/lib/paystack";
import { mzConfig, mzGet } from "@/lib/mztelecoms";

export function mzAutoTopupEnabled(): boolean {
  return process.env.MZ_AUTO_TOPUP === "1" && mzConfig().live && paystackLive();
}

export function mzTopupMinNgn(): number {
  const n = Number(process.env.MZ_TOPUP_MIN_NGN ?? "0");
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Queue one completed MZ purchase exact charge for replenishment. Unique by purchase reference. */
export async function enqueueMzTopup(params: {
  reference: string;
  userId?: string;
  amountNaira: number;
}): Promise<boolean> {
  if (!mzAutoTopupEnabled()) return false;
  const admin = supabaseAdmin();
  if (!admin) return false;
  const amount = Number(params.amountNaira);
  if (!Number.isFinite(amount) || amount <= 0 || !params.reference) return false;
  const { error } = await admin.from("mz_topups").insert({
    reference: params.reference,
    user_id: params.userId && UUID_RE.test(params.userId) ? params.userId : null,
    amount,
    status: "pending",
  });
  if (error) {
    if (!/duplicate|unique/i.test(error.message))
      console.warn("[mz-topup] enqueue failed:", error.message);
    return false;
  }
  return true;
}

async function getSetting(admin: any, key: string): Promise<string | null> {
  const { data } = await admin.from("app_settings").select("value").eq("key", key).maybeSingle();
  return data?.value || null;
}

async function setSetting(admin: any, key: string, value: string): Promise<void> {
  await admin.from("app_settings").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
}

/** Paystack recipient for the MZ reserved account (created once, cached). */
async function ensureMzRecipientCode(admin: any): Promise<string> {
  const existing = await getSetting(admin, "paystack_mz_recipient_code");
  if (existing) return existing;
  let bankCode = process.env.MZ_RESERVED_BANK_CODE || "";
  let accountNumber = process.env.MZ_RESERVED_ACCOUNT_NUMBER || "";
  let accountName = "MZ Telecoms wallet funding";
  if (!bankCode || !accountNumber) {
    const u = await mzGet("/user/");
    const acct = (u?.reservedAccounts || [])[0];
    if (!acct) throw new Error("MZ reserved account not found");
    bankCode = String(acct.bankCode);
    accountNumber = String(acct.accountNumber);
    if (acct.accountName) accountName = String(acct.accountName);
  }
  const r = await paystackCreateTransferRecipient({ accountNumber, bankCode, name: accountName });
  await setSetting(admin, "paystack_mz_recipient_code", r.recipientCode);
  return r.recipientCode;
}

export interface MzTopupRun {
  enabled: boolean;
  pending: number;
  pendingAmount: number;
  transferredAmount: number;
  transferredCount: number;
  error?: string;
}

/**
 * Transfer queued purchase charges to MZ. Called immediately after each
 * completed MZ purchase (after the response) and by cron as backstop.
 * Rows are claimed (pending -> processing) before transferring so that
 * concurrent purchases/cron runs can never double-transfer the same charge.
 * Failed transfers revert to pending and are retried by the next run.
 */
export async function processMzTopups(): Promise<MzTopupRun> {
  const run: MzTopupRun = { enabled: mzAutoTopupEnabled(), pending: 0, pendingAmount: 0, transferredAmount: 0, transferredCount: 0 };
  if (!run.enabled) return run;
  const admin = supabaseAdmin();
  if (!admin) return { ...run, error: "supabase_not_configured" };
  const nowIso = () => new Date().toISOString();

  // Reclaim stale 'processing' rows stuck by a crashed worker (>15 min).
  const staleCutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: stale } = await admin
    .from("mz_topups")
    .select("id,attempts")
    .eq("status", "processing")
    .lt("updated_at", staleCutoff)
    .limit(200);
  for (const r of stale || []) {
    await admin
      .from("mz_topups")
      .update({ status: "pending", attempts: Number(r.attempts || 0) + 1, last_error: "Reclaimed stale processing row", updated_at: nowIso() })
      .eq("id", r.id)
      .eq("status", "processing");
  }

  const { data: rows, error } = await admin
    .from("mz_topups")
    .select("id,amount,attempts")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) return { ...run, error: error.message };

  const pendingRows = rows || [];
  const totalPending = pendingRows.reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);
  run.pending = pendingRows.length;
  run.pendingAmount = totalPending;
  if (!pendingRows.length || totalPending < mzTopupMinNgn()) return run;

  const transferReference = `MZT-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  let claimedIds: string[] = [];
  let claimedAmount = 0;
  try {
    const ids = pendingRows.map((r: any) => r.id);
    const { data: claimed, error: claimErr } = await admin
      .from("mz_topups")
      .update({ status: "processing", transfer_reference: transferReference, updated_at: nowIso() })
      .in("id", ids)
      .eq("status", "pending")
      .select("id");
    if (claimErr) throw new Error(claimErr.message);
    claimedIds = (claimed || []).map((r: any) => String(r.id));
    claimedAmount = pendingRows
      .filter((r: any) => claimedIds.includes(r.id))
      .reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);
    if (!claimedIds.length) {
      // Another worker claimed everything first; it owns the transfer.
      run.pending = 0;
      run.pendingAmount = 0;
      return run;
    }

    const recipientCode = await ensureMzRecipientCode(admin);
    const t = await paystackCreateTransfer({
      amountNaira: claimedAmount,
      recipientCode,
      reference: transferReference,
      reason: "MZ Telecoms wallet top-up (OnePlug float)",
    });
    const { error: upErr } = await admin
      .from("mz_topups")
      .update({ status: "transferred", updated_at: nowIso() })
      .in("id", claimedIds)
      .eq("status", "processing");
    if (upErr)
      console.error("[mz-topup] transfer sent but DB update failed:", upErr.message, "ref", transferReference);
    run.transferredAmount = claimedAmount;
    run.transferredCount = claimedIds.length;
    run.pending = pendingRows.length - claimedIds.length;
    run.pendingAmount = totalPending - claimedAmount;
    console.warn(`[mz-topup] transferred ₦${run.transferredAmount} to MZ reserved account (Paystack ${transferReference}, status ${t.status})`);
  } catch (e: any) {
    const msg = String(e?.message || e);
    console.error("[mz-topup] transfer failed, will retry:", msg);
    const revertIds = claimedIds.length ? claimedIds : pendingRows.map((r: any) => r.id);
    for (const r of pendingRows.filter((x: any) => revertIds.includes(x.id))) {
      await admin
        .from("mz_topups")
        .update({ status: "pending", attempts: Number(r.attempts || 0) + 1, last_error: msg.slice(0, 500), updated_at: nowIso() })
        .eq("id", r.id);
    }
    run.error = msg;
  }
  return run;
}
