// Paystack client (SERVER ONLY). Same flow as the source project's
// wallet/views.py: initialise → redirect to Paystack → verify on return,
// plus a signed webhook (charge.success) that credits the wallet idempotently.
//
// Live-only: there is NO simulated funding. If PAYSTACK_SECRET_KEY is unset,
// calls fail with a clear "not configured" error instead of faking a payment.

import crypto from "crypto";

export const paystackLive = (): boolean => !!process.env.PAYSTACK_SECRET_KEY;

/** Return the configured secret key, or throw a clear configuration error. */
export function assertPaystackConfigured(): string {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new Error("Paystack is not configured on the server (PAYSTACK_SECRET_KEY)");
  return secret;
}

/** Declared PAYSTACK_ENVIRONMENT when set, else derived from the key prefix. */
export function paystackEnvironment(): "test" | "live" {
  const declared = (process.env.PAYSTACK_ENVIRONMENT || "").trim().toLowerCase();
  if (declared === "test" || declared === "live") return declared;
  return (process.env.PAYSTACK_SECRET_KEY || "").startsWith("sk_test_") ? "test" : "live";
}

export function paystackPublicKeyConfigured(): boolean {
  return !!((process.env.PAYSTACK_PUBLIC_KEY || process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || "").trim());
}

export function paystackWebhookSecretConfigured(): boolean {
  return !!((process.env.PAYSTACK_WEBHOOK_SECRET || "").trim());
}

/** Webhook signing secret: PAYSTACK_WEBHOOK_SECRET when set, else the secret key (Paystack's default). */
function webhookSecret(): string {
  return (process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY || "").trim();
}

/**
 * Guard for Dedicated Virtual Account allocation: a key must be present and
 * any declared PAYSTACK_ENVIRONMENT must match the key actually in use, so
 * a test key can never allocate live accounts (or vice versa).
 */
export function paystackDvaReady(): { ok: boolean; reason?: string } {
  const secret = (process.env.PAYSTACK_SECRET_KEY || "").trim();
  if (!secret) return { ok: false, reason: "Paystack is not configured on the server (PAYSTACK_SECRET_KEY)" };
  const declared = (process.env.PAYSTACK_ENVIRONMENT || "").trim().toLowerCase();
  if (declared === "test" && !secret.startsWith("sk_test_")) {
    return { ok: false, reason: "PAYSTACK_ENVIRONMENT is set to test but the configured secret key is not a test key" };
  }
  if (declared === "live" && !secret.startsWith("sk_live_")) {
    return { ok: false, reason: "PAYSTACK_ENVIRONMENT is set to live but the configured secret key is not a live key" };
  }
  return { ok: true };
}

const API = "https://api.paystack.co";

export async function paystackInitialize(params: {
  email: string;
  amountNaira: number;
  reference: string;
  callbackUrl?: string;
  metadata?: Record<string, any>;
}): Promise<{ authorizationUrl: string | null; raw: any }> {
  const secret = assertPaystackConfigured();
  const res = await fetch(`${API}/transaction/initialize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: params.email,
      amount: Math.round(params.amountNaira * 100), // kobo
      reference: params.reference,
      callback_url: params.callbackUrl,
      metadata: params.metadata || {},
    }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!data?.status) throw new Error(data?.message || "Paystack initialise failed");
  return { authorizationUrl: data.data.authorization_url, raw: data };
}

export async function paystackVerify(reference: string): Promise<{
  success: boolean;
  amountNaira: number;
  email?: string;
  metadata?: Record<string, any>;
  raw: any;
}> {
  const secret = assertPaystackConfigured();
  const res = await fetch(`${API}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secret}` },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  const d = data?.data || {};
  return {
    success: !!data?.status && d.status === "success" && d.currency === "NGN",
    amountNaira: Number(d.amount || 0) / 100,
    email: d.customer?.email,
    metadata: d.metadata || {},
    raw: data,
  };
}

/** Settled balance per currency (kobo → naira). Used by the admin panel. */
export async function paystackBalance(): Promise<Record<string, number>> {
  const secret = assertPaystackConfigured();
  const res = await fetch(`${API}/balance`, {
    headers: { Authorization: `Bearer ${secret}` },
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (!data?.status) throw new Error(data?.message || "Paystack balance failed");
  const out: Record<string, number> = {};
  for (const row of data?.data || []) {
    const cur = String(row.currency || "NGN").toUpperCase();
    out[cur] = Number(row.balance || 0) / 100;
  }
  return out;
}

/** Verify `x-paystack-signature` = hex(HMAC-SHA512(rawBody, secret)). */
export function verifyPaystackWebhook(rawBody: string, signature: string | null): boolean {
  const secret = webhookSecret();
  if (!secret || !signature) return false;
  const expected = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* =======================================================================
 * Dedicated Virtual Accounts (DVA)
 * One persistent bank account per customer for wallet funding by transfer.
 * Docs: https://paystack.com/docs/api/dedicated-virtual-account/
 * ======================================================================= */

export interface PaystackDvaCustomer {
  id?: number | string;
  customer_code?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
}

export interface PaystackDvaAccount {
  id?: number | string;
  created_at?: string;
  updated_at?: string;
  account_number?: string;
  account_name?: string;
  currency?: string;
  active?: boolean;
  assigned?: boolean;
  bank?: { name?: string; id?: number | string; slug?: string } | null;
  assignment?: { integration?: string; assignee_id?: number | string; assignee_type?: string; expired?: boolean; account_type?: string; assigned_at?: string } | null;
  customer?: PaystackDvaCustomer | null;
}

export interface PaystackDvaProvider {
  provider_slug: string;
  bank_id: number;
  bank_name: string;
  id?: number;
}

async function paystackApi<T>(path: string, init?: RequestInit): Promise<T> {
  const secret = assertPaystackConfigured();
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch { throw new Error(`Paystack returned a non-JSON response (${res.status})`); }
  if (!res.ok || json?.status !== true) {
    throw new Error(json?.message || `Paystack request failed (${res.status})`);
  }
  return json.data as T;
}

/** Create (or fetch by email) a Paystack customer. Returns the customer object with customer_code. */
export async function paystackCreateCustomer(input: { email: string; first_name: string; last_name: string; phone?: string }): Promise<PaystackDvaCustomer> {
  const body: Record<string, any> = { email: input.email, first_name: input.first_name, last_name: input.last_name };
  if (input.phone) body.phone = input.phone;
  try {
    return await paystackApi<PaystackDvaCustomer>("/customer", { method: "POST", body: JSON.stringify(body) });
  } catch (e: any) {
    // Paystack rejects duplicate emails — fetch the existing customer instead.
    if (/already exists/i.test(String(e?.message || ""))) {
      return await paystackApi<PaystackDvaCustomer>(`/customer/${encodeURIComponent(input.email)}`, { method: "GET" });
    }
    throw e;
  }
}

export async function paystackGetCustomerByCode(customerCode: string): Promise<PaystackDvaCustomer> {
  return paystackApi<PaystackDvaCustomer>(`/customer/${encodeURIComponent(customerCode)}`, { method: "GET" });
}

/**
 * Synchronous DVA allocation for an existing Paystack customer.
 * Preferred bank is a provider slug (see paystackAvailableProviders).
 */
export async function paystackCreateDedicatedAccount(input: { customer: string; preferred_bank?: string; first_name?: string; last_name?: string; phone?: string }): Promise<PaystackDvaAccount> {
  const body: Record<string, any> = { customer: input.customer };
  if (input.preferred_bank) body.preferred_bank = input.preferred_bank;
  if (input.first_name) body.first_name = input.first_name;
  if (input.last_name) body.last_name = input.last_name;
  if (input.phone) body.phone = input.phone;
  return paystackApi<PaystackDvaAccount>("/dedicated_account", { method: "POST", body: JSON.stringify(body) });
}

export async function paystackFetchDedicatedAccount(id: string | number): Promise<PaystackDvaAccount> {
  return paystackApi<PaystackDvaAccount>(`/dedicated_account/${encodeURIComponent(String(id))}`, { method: "GET" });
}

export async function paystackListDedicatedAccounts(params?: { customer?: string; active?: boolean; currency?: string }): Promise<PaystackDvaAccount[]> {
  const qs = new URLSearchParams();
  if (params?.customer) qs.set("customer", params.customer);
  if (params?.active !== undefined) qs.set("active", String(params.active));
  if (params?.currency) qs.set("currency", params.currency);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return paystackApi<PaystackDvaAccount[]>(`/dedicated_account${suffix}`, { method: "GET" });
}

/** Banks currently able to provide DVAs (provider_slug is the preferred_bank value). */
export async function paystackAvailableProviders(): Promise<PaystackDvaProvider[]> {
  return paystackApi<PaystackDvaProvider[]>("/dedicated_account/available_providers", { method: "GET" });
}

/**
 * Paystack / transaction requery: asks Paystack to reprocess any pending
 * charge for this bank account (webhook follows if found). Rate-limited by
 * Paystack to once per 10 minutes per account.
 */
export async function paystackRequeryDedicatedAccount(accountNumber: string, providerSlug?: string, date?: string): Promise<void> {
  const qs = new URLSearchParams({ account_number: accountNumber });
  if (providerSlug) qs.set("provider_slug", providerSlug);
  if (date) qs.set("date", date);
  await paystackApi(`/dedicated_account/requery?${qs.toString()}`, { method: "GET" });
}

/** Lightweight authenticated call used by the admin connection test. */
export async function paystackListBanks(limit = 1): Promise<void> {
  await paystackApi(`/bank?perPage=${limit}`, { method: "GET" });
}

export const newFundingReference = (): string =>
  `PLUG-FUND-${Date.now()}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;

export async function paystackCreateTransferRecipient(params: {
  accountNumber: string;
  bankCode: string;
  name: string;
}): Promise<{ recipientCode: string; raw: any }> {
  const secret = assertPaystackConfigured();
  const res = await fetch(`${API}/transferrecipient`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "nuban",
      name: params.name,
      account_number: params.accountNumber,
      bank_code: params.bankCode,
      currency: "NGN",
    }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!data?.status || !data?.data?.recipient_code)
    throw new Error(data?.message || "Paystack transfer recipient creation failed");
  return { recipientCode: data.data.recipient_code, raw: data };
}

export async function paystackCreateTransfer(params: {
  amountNaira: number;
  recipientCode: string;
  reference: string;
  reason?: string;
}): Promise<{ status: string; transferCode?: string; raw: any }> {
  const secret = assertPaystackConfigured();
  const res = await fetch(`${API}/transfer`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      source: "balance",
      amount: Math.round(params.amountNaira * 100), // kobo
      reference: params.reference,
      recipient: params.recipientCode,
      reason: params.reason || "MZ Telecoms wallet top-up",
    }),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!data?.status) throw new Error(data?.message || "Paystack transfer failed");
  return { status: String(data.data?.status || "pending"), transferCode: data.data?.transfer_code, raw: data };
}
