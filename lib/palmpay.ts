// PalmPay Open API client (SERVER ONLY) — Virtual Account (Pay-In) product.
//
// Docs: https://docs.palmpay.com/en/pay-in
//   Create VA:  POST /api/v2/virtual/account/label/create
//   Query VA:   POST /api/v2/virtual/account/label/queryOne
//   Order detail: POST /api/v2/virtual/order/detail
//
// Signing (https://docs.palmpay.com/en/basics-of-access-signature-method):
//   1. sort non-empty params by key (ASCII), join as k1=v1&k2=v2 (values trimmed)
//   2. md5Str = MD5(strA) uppercased
//   3. request:  SHA1WithRSA sign md5Str with the MERCHANT private key → Signature header
//      webhook: verify md5Str against `sign` with the PALMPAY platform public key
//
// Env (set in Vercel/.env.local once PalmPay activates the Virtual Account product):
//   PALMPAY_APP_ID        e.g. L231127063379321376521  (Authorization: Bearer <id>)
//   PALMPAY_PRIVATE_KEY   merchant RSA private key (PEM text or raw base64 DER)
//   PALMPAY_PUBLIC_KEY    PalmPay platform RSA public key (PEM or raw base64 DER)
//   PALMPAY_ENV           "sandbox" | "production" (default production)
//   PALMPAY_BASE_URL      optional override

import crypto from "crypto";

export function palmpayBaseUrl(): string {
  const override = (process.env.PALMPAY_BASE_URL || "").trim().replace(/\/$/, "");
  if (override) return override;
  return (process.env.PALMPAY_ENV || "production").toLowerCase() === "sandbox"
    ? "https://open-gw-sandbox.palmpay-inc.com"
    : "https://open-gw-prod.palmpay-inc.com";
}

export function palmpayConfig(): { live: boolean; webhookLive: boolean; appId: string; base: string } {
  const appId = (process.env.PALMPAY_APP_ID || "").trim();
  const privateKey = (process.env.PALMPAY_PRIVATE_KEY || "").trim();
  const publicKey = (process.env.PALMPAY_PUBLIC_KEY || "").trim();
  return {
    live: !!(appId && privateKey),
    webhookLive: !!(appId && privateKey && publicKey),
    appId,
    base: palmpayBaseUrl(),
  };
}

export const palmpayConfigured = (): boolean => palmpayConfig().live;
export const palmpayWebhookConfigured = (): boolean => palmpayConfig().webhookLive;

/** Accept a PEM block, a PEM-body, or a raw base64 DER key (PalmPay portal format). */
function loadKey(raw: string, kind: "private" | "public"): crypto.KeyObject {
  const trimmed = raw.trim().replace(/\\n/g, "\n");
  if (trimmed.includes("-----BEGIN")) {
    return kind === "private" ? crypto.createPrivateKey(trimmed) : crypto.createPublicKey(trimmed);
  }
  const der = Buffer.from(trimmed.replace(/\s+/g, ""), "base64");
  try {
    return kind === "private"
      ? crypto.createPrivateKey({ key: der, format: "der", type: "pkcs8" })
      : crypto.createPublicKey({ key: der, format: "der", type: "spki" });
  } catch {
    // Some portals hand out a bare PKCS#1 key body; wrap it as PEM and retry.
    const label = kind === "private" ? "RSA PRIVATE KEY" : "PUBLIC KEY";
    const body = der.toString("base64").match(/.{1,64}/g)?.join("\n") || "";
    const pem = `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----`;
    return kind === "private" ? crypto.createPrivateKey(pem) : crypto.createPublicKey(pem);
  }
}

function signString(params: Record<string, any>, skipSign = false): string {
  const keys = Object.keys(params)
    .filter((k) => (skipSign ? k !== "sign" : true))
    .filter((k) => {
      const v = params[k];
      return v !== null && v !== undefined && String(v).trim() !== "";
    })
    .sort();
  return keys.map((k) => `${k}=${String(params[k]).trim()}`).join("&");
}

function md5Upper(strA: string): string {
  return crypto.createHash("md5").update(strA, "utf8").digest("hex").toUpperCase();
}

export function palmpaySign(params: Record<string, any>, privateKeyRaw?: string): string {
  const raw = privateKeyRaw || (process.env.PALMPAY_PRIVATE_KEY || "").trim();
  if (!raw) throw new Error("PalmPay private key is not configured (PALMPAY_PRIVATE_KEY)");
  const key = loadKey(raw, "private");
  const signer = crypto.createSign("RSA-SHA1");
  signer.update(md5Upper(signString(params)), "utf8");
  signer.end();
  return signer.sign(key, "base64");
}

export function palmpayVerify(params: Record<string, any>, signature: string, publicKeyRaw?: string): boolean {
  const raw = publicKeyRaw || (process.env.PALMPAY_PUBLIC_KEY || "").trim();
  if (!raw || !signature) return false;
  let sign = signature;
  try {
    sign = decodeURIComponent(signature);
  } catch {
    /* keep raw value */
  }
  try {
    const key = loadKey(raw, "public");
    const verifier = crypto.createVerify("RSA-SHA1");
    verifier.update(md5Upper(signString(params, true)), "utf8");
    verifier.end();
    return verifier.verify(key, Buffer.from(sign, "base64"));
  } catch {
    return false;
  }
}

const nonceStr = (): string => crypto.randomBytes(16).toString("hex"); // 32 chars

export class PalmPayError extends Error {
  respCode?: string;
  raw?: any;
  constructor(message: string, respCode?: string, raw?: any) {
    super(message);
    this.name = "PalmPayError";
    this.respCode = respCode;
    this.raw = raw;
  }
}

async function palmpayPost(path: string, business: Record<string, any>): Promise<any> {
  const cfg = palmpayConfig();
  if (!cfg.live) throw new PalmPayError("PalmPay is not configured on the server (PALMPAY_APP_ID / PALMPAY_PRIVATE_KEY)");
  const body: Record<string, any> = {
    ...business,
    requestTime: Date.now(),
    version: "V2.0",
    nonceStr: nonceStr(),
  };
  const signature = palmpaySign(body);
  const res = await fetch(`${cfg.base}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.appId}`,
      countryCode: "NG",
      Signature: signature,
      "Content-Type": "application/json;charset=UTF-8",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  const code = data?.respCode != null ? String(data.respCode) : "";
  if (!res.ok || (code && code !== "00000000") || data?.status === false) {
    throw new PalmPayError(
      String(data?.respMsg || data?.message || `PalmPay request failed (${res.status})`),
      code || undefined,
      data
    );
  }
  return data;
}

export interface PalmPayVirtualAccount {
  virtualAccountName: string;
  virtualAccountNo: string;
  status: string; // Enabled | Disabled | Deleted
  identityType?: string;
  email?: string;
  customerName?: string;
  accountReference?: string;
}

/** Create the dedicated virtual account for one customer (BVN/NIN checked by PalmPay). */
export async function palmpayCreateVirtualAccount(input: {
  virtualAccountName: string;
  identityType: "personal" | "personal_nin" | "company";
  licenseNumber: string; // BVN (personal) / NIN (personal_nin) / CAC (company)
  customerName: string;
  email?: string;
  accountReference?: string;
}): Promise<{ account: PalmPayVirtualAccount; raw: any }> {
  const data = await palmpayPost("/api/v2/virtual/account/label/create", {
    virtualAccountName: input.virtualAccountName.slice(0, 200),
    identityType: input.identityType,
    licenseNumber: input.licenseNumber,
    ...(input.email ? { email: input.email } : {}),
    customerName: input.customerName.slice(0, 200),
    ...(input.accountReference ? { accountReference: input.accountReference.slice(0, 120) } : {}),
  });
  const d = data?.data || {};
  if (!d.virtualAccountNo) throw new PalmPayError("PalmPay did not return an account number", data?.respCode, data);
  return {
    account: {
      virtualAccountName: String(d.virtualAccountName || input.virtualAccountName),
      virtualAccountNo: String(d.virtualAccountNo),
      status: String(d.status || "Enabled"),
      identityType: d.identityType,
      email: d.email,
      customerName: d.customerName,
      accountReference: d.accountReference,
    },
    raw: data,
  };
}

/** Query a virtual account's current status/details by account number. */
export async function palmpayQueryVirtualAccount(virtualAccountNo: string): Promise<{ account: PalmPayVirtualAccount; raw: any }> {
  const data = await palmpayPost("/api/v2/virtual/account/label/queryOne", { virtualAccountNo });
  const d = data?.data || {};
  return {
    account: {
      virtualAccountName: String(d.virtualAccountName || ""),
      virtualAccountNo: String(d.virtualAccountNo || virtualAccountNo),
      status: String(d.status || ""),
      identityType: d.identityType,
      email: d.email,
      customerName: d.customerName,
      accountReference: d.accountReference,
    },
    raw: data,
  };
}

export interface PalmPayOrderDetail {
  orderNo: string;
  orderStatus: number; // VA order status: 1 = Success, 2 = Failed, 3 = Processing, 0 = Init
  currency: string;
  orderAmountKobo: number; // PalmPay reports the smallest unit (100 = ₦1)
  reference?: string;
  payerAccountNo?: string;
  payerAccountName?: string;
  payerBankName?: string;
  virtualAccountNo?: string;
  virtualAccountName?: string;
  accountReference?: string;
  sessionId?: string;
  raw: any;
}

/** Re-query a pay-in order (used to independently confirm a webhook before crediting). */
export async function palmpayOrderDetail(orderNo: string): Promise<PalmPayOrderDetail> {
  const data = await palmpayPost("/api/v2/virtual/order/detail", { orderNo });
  const d = data?.data || {};
  return {
    orderNo: String(d.orderNo || orderNo),
    orderStatus: Number(d.orderStatus),
    currency: String(d.currency || "NGN"),
    orderAmountKobo: Number(d.orderAmount || 0),
    reference: d.reference || undefined,
    payerAccountNo: d.payerAccountNo || undefined,
    payerAccountName: d.payerAccountName || undefined,
    payerBankName: d.payerBankName || undefined,
    virtualAccountNo: d.virtualAccountNo || undefined,
    virtualAccountName: d.virtualAccountName || undefined,
    accountReference: d.accountReference || undefined,
    sessionId: d.sessionId || d.sessonId || undefined,
    raw: data,
  };
}
