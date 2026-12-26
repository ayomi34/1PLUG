// Paystack Dedicated Virtual Account (DVA) server logic.
// One persistent Paystack bank account per customer for wallet funding by
// bank transfer. Deposits arrive ONLY via signed Paystack webhooks
// (charge.success with channel "dedicated_nuban") — the frontend can never
// credit a wallet. Money movement reuses lib/wallet-server creditWallet()
// (atomic vtu_credit_wallet RPC, idempotent by reference); this module adds
// the payment_transactions ledger row around it and returns 500s on
// processing failures so Paystack retries (and requery can reconcile).
import { supabaseAdmin } from "@/lib/supabase";
import { creditWallet } from "@/lib/wallet-server";
import {
  paystackCreateCustomer,
  paystackCreateDedicatedAccount,
  paystackListDedicatedAccounts,
  paystackRequeryDedicatedAccount,
  paystackDvaReady,
  type PaystackDvaAccount,
} from "@/lib/paystack";

export type DvaStatus = "creating" | "active" | "failed" | "inactive";

export function shapeVirtualAccount(row: any) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    provider: row.provider,
    accountNumber: row.account_number || null,
    accountName: row.account_name || null,
    bankName: row.bank_name || null,
    bankSlug: row.bank_slug || null,
    currency: row.currency || "NGN",
    status: row.status,
    allocatedAt: row.allocated_at || null,
    createdAt: row.created_at,
  };
}

function splitName(fullName: string): { first: string; last: string } {
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "Customer", last: "Customer" };
  if (parts.length === 1) return { first: parts[0], last: parts[0] };
  return { first: parts[0], last: parts.slice(1).join(" ") };
}

/** Map a Paystack DVA object onto our virtual_accounts row (sans user/provider). */
function accountPatch(acct: PaystackDvaAccount, customerCode?: string | null) {
  const customer = (acct as any).customer || {};
  return {
    provider_customer_code: customerCode || customer.customer_code || null,
    provider_customer_id: customer.id != null ? String(customer.id) : null,
    provider_account_id: acct.id != null ? String(acct.id) : null,
    account_number: acct.account_number || null,
    account_name: acct.account_name || null,
    bank_name: acct.bank?.name || null,
    bank_id: acct.bank?.id != null ? String(acct.bank.id) : null,
    bank_slug: acct.bank?.slug || null,
    currency: (acct.currency || "NGN").toUpperCase(),
    allocated_at: acct.assignment?.assigned_at || acct.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

async function loadProfile(admin: any, userId: string) {
  const { data } = await admin
    .from("profiles")
    .select("id, full_name, email, phone")
    .eq("id", userId)
    .maybeSingle();
  return data || null;
}

async function getOrCreateDbRow(admin: any, userId: string) {
  const { data: existing } = await admin
    .from("virtual_accounts")
    .select("*")
    .eq("user_id", userId)
    .eq("provider", "paystack")
    .maybeSingle();
  if (existing) return existing;
  const { data: inserted, error } = await admin
    .from("virtual_accounts")
    .insert({ user_id: userId, provider: "paystack", status: "creating" })
    .select("*")
    .single();
  if (!error && inserted) return inserted;
  // Lost a race with another request — re-read the winner.
  const { data: again } = await admin
    .from("virtual_accounts")
    .select("*")
    .eq("user_id", userId)
    .eq("provider", "paystack")
    .maybeSingle();
  return again || null;
}

/**
 * Ensure the customer has exactly one active Paystack DVA, creating it when
 * missing. Returns { account } or { error, status } for the API layer.
 * Only the synchronous create-or-return flow consumes the one-account quota;
 * async assign (webhook-completed) is not used for customer-facing creation.
 */
export async function ensurePaystackDva(user: { id: string; email?: string | null }): Promise<
  { account: any } | { error: string; status: number; allocated: boolean }
> {
  const admin = supabaseAdmin();
  if (!admin) return { error: "Accounts are not configured on the server yet.", status: 503, allocated: false };

  const ready = paystackDvaReady();
  if (!ready.ok) return { error: ready.reason!, status: 503, allocated: false };

  const row = await getOrCreateDbRow(admin, user.id);
  if (!row) return { error: "Could not prepare your dedicated account. Please try again.", status: 500, allocated: false };
  if (row.status === "active" && row.account_number) return { account: shapeVirtualAccount(row) };

  const profile = await loadProfile(admin, user.id);
  const email = (profile?.email || user.email || "").trim().toLowerCase();
  if (!email) return { error: "A valid email address is required to create your dedicated account.", status: 400, allocated: false };
  const { first, last } = splitName(profile?.full_name || "");
  const phone = (profile?.phone || "").trim() || undefined;

  try {
    let customerCode: string | undefined = row.provider_customer_code || undefined;
    if (!customerCode) {
      const customer = await paystackCreateCustomer({ email, first_name: first, last_name: last, phone });
      customerCode = customer.customer_code;
      if (!customerCode) throw new Error("Paystack did not return a customer code");
      await admin
        .from("virtual_accounts")
        .update({
          provider_customer_code: customerCode,
          provider_customer_id: customer.id != null ? String(customer.id) : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
    }

    let acct: PaystackDvaAccount | null = null;
    try {
      const list = await paystackListDedicatedAccounts({ customer: customerCode, active: true, currency: "NGN" });
      acct = (list || []).find((a) => a.account_number) || null;
    } catch { /* list is best-effort; creation below is authoritative */ }

    if (!acct) {
      acct = await paystackCreateDedicatedAccount({
        customer: customerCode,
        first_name: first,
        last_name: last,
        phone,
      });
    }
    if (!acct?.account_number) throw new Error("Paystack did not return a bank account");

    const patch = accountPatch(acct, customerCode);
    const { data: updated, error: updErr } = await admin
      .from("virtual_accounts")
      .update({ ...patch, status: "active", allocation_error: null })
      .eq("id", row.id)
      .select("*")
      .single();
    if (updErr) {
      // A concurrent request may have stored the same account — return theirs.
      const { data: winner } = await admin
        .from("virtual_accounts")
        .select("*")
        .eq("user_id", user.id)
        .eq("provider", "paystack")
        .maybeSingle();
      if (winner?.status === "active" && winner.account_number) return { account: shapeVirtualAccount(winner) };
      throw updErr;
    }
    return { account: shapeVirtualAccount(updated) };
  } catch (e: any) {
    const message = String(e?.message || "Paystack allocation failed");
    await admin
      .from("virtual_accounts")
      .update({ status: "failed", allocation_error: message.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("id", row.id)
      .then(() => {}, () => {});
    return { error: `We could not create your dedicated account right now (${message}). Please try again shortly.`, status: 502, allocated: false };
  }
}

/**
 * Find the customer a deposit belongs to. Primary key: the Paystack
 * customer_code carried on the DVA charge. Fallback: the receiving
 * dedicated account number (sender data is never used for identity).
 */
export async function findUserByDvaCharge(charge: any): Promise<{ userId: string; account: any } | null> {
  const admin = supabaseAdmin();
  if (!admin) return null;
  const customerCode = charge?.customer?.customer_code;
  if (customerCode) {
    const { data } = await admin
      .from("virtual_accounts")
      .select("*")
      .eq("provider", "paystack")
      .eq("provider_customer_code", customerCode)
      .maybeSingle();
    if (data?.user_id) return { userId: data.user_id, account: data };
  }
  const accountNumber = charge?.authorization?.receiver_account_number || charge?.authorization?.account_number;
  if (accountNumber) {
    const { data } = await admin
      .from("virtual_accounts")
      .select("*")
      .eq("provider", "paystack")
      .eq("account_number", accountNumber)
      .maybeSingle();
    if (data?.user_id) return { userId: data.user_id, account: data };
  }
  return null;
}

/**
 * Credit a wallet from a verified Paystack DVA charge. Idempotent at three
 * layers: payment_transactions unique (provider, external_reference) claim,
 * wallet_transactions reference via creditWallet, and a completed-row check.
 * Returns "credited", "already", or throws so the webhook answers 500 and
 * Paystack retries (requery can also reconcile later).
 */
export async function processDvaCharge(charge: any): Promise<"credited" | "already"> {
  const admin = supabaseAdmin();
  if (!admin) throw new Error("wallet_unavailable");
  const provider = "paystack";
  const reference = String(charge?.reference || "").trim();
  if (!reference) throw new Error("missing_reference");
  const amountNgn = Number(charge?.amount || 0) / 100;
  if (!(amountNgn > 0)) throw new Error("invalid_amount");
  const channel = String(charge?.channel || charge?.authorization?.channel || "dedicated_nuban");
  const paidAt = charge?.paid_at || charge?.created_at || new Date().toISOString();

  const owner = await findUserByDvaCharge(charge);
  if (!owner) throw new Error("unknown_customer");

  // Claim the payment row first — the unique constraint makes concurrent
  // duplicate webhooks safe (the loser sees the completed claim and stops).
  const claim = {
    user_id: owner.userId,
    provider,
    external_reference: reference,
    amount: amountNgn,
    currency: "NGN",
    payment_channel: channel,
    status: "processing",
    webhook_event_id: reference,
    paid_at: paidAt,
    updated_at: new Date().toISOString(),
  };
  const { data: inserted, error: insErr } = await admin
    .from("payment_transactions")
    .insert(claim)
    .select("*")
    .single();
  if (insErr) {
    const { data: existing } = await admin
      .from("payment_transactions")
      .select("*")
      .eq("provider", provider)
      .eq("external_reference", reference)
      .maybeSingle();
    if (!existing) throw insErr;
    if (existing.status === "completed") return "already";
    if (existing.status === "failed") throw new Error(existing.failure_reason || "payment_failed");
    // status pending/processing: a previous attempt may have died mid-flight.
    // creditWallet is idempotent by reference, so re-running is safe.
  }

  const senderName = charge?.authorization?.sender_name || "";
  const senderBank = charge?.authorization?.sender_bank || "";
  const description = "Wallet funding — Paystack bank transfer";
  const meta: Record<string, any> = {
    provider,
    channel,
    externalReference: reference,
    virtualAccountId: owner.account?.id || null,
    accountNumber: owner.account?.account_number || null,
    bankName: owner.account?.bank_name || null,
    senderName: senderName || undefined,
    senderBank: senderBank || undefined,
  };

  const credited = await creditWallet(owner.userId, amountNgn, reference, description, {
    notifyDeposit: true,
    depositSource: "Paystack bank transfer",
  });
  if (!credited) throw new Error("credit_failed");

  // Stamp DVA context onto the ledger row the RPC just wrote (non-money
  // field; the credit itself already landed atomically).
  await admin
    .from("wallet_transactions")
    .update({ meta })
    .eq("reference", reference)
    .then(() => {}, () => {});

  await admin
    .from("payment_transactions")
    .update({ status: "completed", paid_at: paidAt, failure_reason: null, updated_at: new Date().toISOString() })
    .eq("provider", provider)
    .eq("external_reference", reference)
    .then(() => {}, () => {});
  return "credited";
}

/**
 * Reconciliation: ask Paystack to re-check pending transfers into this
 * account. Paystack then re-sends charge.success webhooks for anything
 * found (rate-limited to once per 10 minutes per account on their side).
 */
export async function requeryCustomerDva(userId: string): Promise<{ ok: boolean; error?: string }> {
  const admin = supabaseAdmin();
  if (!admin) return { ok: false, error: "Accounts are not configured on the server yet." };
  const { data: row } = await admin
    .from("virtual_accounts")
    .select("*")
    .eq("user_id", userId)
    .eq("provider", "paystack")
    .maybeSingle();
  if (!row?.account_number) return { ok: false, error: "No dedicated account found for this customer." };
  try {
    await paystackRequeryDedicatedAccount(row.account_number, row.bank_slug || undefined);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || "Requery failed") };
  }
}
