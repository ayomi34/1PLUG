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
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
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
