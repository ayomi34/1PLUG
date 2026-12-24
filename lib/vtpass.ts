// VTPass client (SERVER ONLY — never import from client components).
//
// Original TypeScript implementation of the public VTPass HTTP contract,
// following the integration pattern of the GitHub project dreww01/VTU
// (transactions/providers/vtpass.py): headers `api-key` + `secret-key`,
// POST /pay, POST /merchant-verify, POST /requery,
// GET /service-variations?serviceID=…, success code "000"/"0000",
// provider status delivered/pending/failed.
//
// Live-only: there is NO simulated mode. Every call goes to the real
// VTPass endpoint, and if the server keys are missing the call fails
// loudly ("not configured") instead of faking a successful vending.

import { EXAM_SELL_PRICE_OVERRIDES, fallbackPlansForService, type Category, type Plan } from "./catalog";
import { effectiveMarkupPercent } from "./pricing";

export interface VtpassConfig {
  baseUrl: string;
  apiKey: string;
  publicKey: string;
  secretKey: string;
  live: boolean;
}

export function vtpassConfig(): VtpassConfig {
  const apiKey = process.env.VTPASS_API_KEY || "";
  const publicKey = process.env.VTPASS_PUBLIC_KEY || "";
  const secretKey = process.env.VTPASS_SECRET_KEY || "";
  return {
    baseUrl: (process.env.VTPASS_BASE_URL || "https://sandbox.vtpass.com/api").replace(/\/$/, ""),
    apiKey,
    publicKey,
    secretKey,
    live: !!apiKey && !!secretKey,
  };
}

/** Throw a clear configuration error when VTPass keys are absent. */
export function assertVtpassConfigured(cfg: VtpassConfig = vtpassConfig()): void {
  if (!cfg.live) {
    throw new Error("VTPass API keys are not configured on the server (VTPASS_API_KEY / VTPASS_SECRET_KEY)");
  }
}

export const markupPercent = (): number => {
  const n = Number(process.env.PRICE_MARKUP_PERCENT || 0);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

export const applyMarkup = (cost: number, pct?: number): number =>
  Math.round(cost * (1 + (pct ?? markupPercent()) / 100) * 100) / 100;

async function vtpassFetch(path: string, init?: RequestInit, timeoutMs = 30000): Promise<any> {
  const cfg = vtpassConfig();
  assertVtpassConfigured(cfg);
  // VTPass auth: GET requests use api-key + public-key; POST (payments) use
  // api-key + secret-key. Fall back to the secret key for GET if no public
  // key has been configured yet.
  const isGet = ((init?.method || "GET") as string).toUpperCase() === "GET";
  const res = await fetch(`${cfg.baseUrl}/${path.replace(/^\//, "")}`, {
    ...init,
    // Hard timeout: a hung provider response must fail (and refund) instead
    // of leaving the customer's purchase spinning/pending indefinitely.
    signal: (init as any)?.signal || AbortSignal.timeout(timeoutMs),
    headers: {
      "api-key": cfg.apiKey,
      ...(isGet && cfg.publicKey ? { "public-key": cfg.publicKey } : { "secret-key": cfg.secretKey }),
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`VTPass returned a non-JSON response (HTTP ${res.status})`);
  }
}

export interface PurchaseInput {
  category: Category;
  serviceID: string;
  phone: string;
  amount: number;
  request_id: string;
  variation_code?: string;
  billersCode?: string; // IUC (cable) / meter no (electricity) / exam profile ref
  meterType?: "prepaid" | "postpaid";
}

export interface PurchaseOutcome {
  status: "completed" | "pending" | "failed";
  providerStatus: string;
  providerCode: string;
  message: string;
  token?: string;
  pin?: string;
  serial?: string;
  raw: any;
}

/** Normalise a VTPass /pay response the same way the source project does. */
export function normalisePayResponse(data: any, input: PurchaseInput): PurchaseOutcome {
  const code = String(data?.code ?? "ERROR");
  const tx = data?.content?.transactions || {};
  const pStatus = String(tx.status || "").toLowerCase();
  const success = (code === "000" || code === "0000") && (pStatus === "delivered" || pStatus === "success");
  const pending = ["pending", "processing", ""].includes(pStatus) && (code === "000" || code === "0000");
  const token =
    data?.token || data?.purchased_code || data?.content?.token || tx.token || undefined;
  const pin =
    data?.pin || data?.content?.pin || data?.purchased_code || tx.pin || undefined;
  return {
    status: success ? "completed" : pending && pStatus !== "" ? "pending" : success ? "completed" : pStatus === "" && code === "000" ? "pending" : "failed",
    providerStatus: pStatus || code,
    providerCode: code,
    message: data?.response_description || data?.message || (success ? "Delivered successfully" : "Provider response received"),
    token: token ? String(token) : undefined,
    pin: pin && input.category === "exam" ? String(pin) : undefined,
    serial: tx.serial || data?.serial || undefined,
    raw: data,
  };
}

export async function vtpassPay(input: PurchaseInput): Promise<PurchaseOutcome> {
  assertVtpassConfigured();

  const payload: Record<string, any> = {
    request_id: input.request_id,
    serviceID: input.serviceID,
    phone: input.phone,
    amount: String(input.amount),
  };
  if (input.category === "data" || input.category === "cable" || input.category === "exam") {
    payload.variation_code = input.variation_code;
  }
  if (input.category === "cable" || input.category === "electricity" || input.category === "exam") {
    payload.billersCode = input.billersCode;
  }
  if (input.category === "electricity") {
    payload.variation_code = input.meterType; // prepaid | postpaid, per VTPass contract
  }

  const data = await vtpassFetch("pay", { method: "POST", body: JSON.stringify(payload) }, 60000);
  return normalisePayResponse(data, input);
}

export async function vtpassRequery(requestId: string): Promise<{ status: "completed" | "pending" | "failed"; raw: any }> {
  assertVtpassConfigured();
  const data = await vtpassFetch("requery", {
    method: "POST",
    body: JSON.stringify({ request_id: requestId }),
  });
  const tx = data?.content?.transactions || {};
  const p = String(tx.status || "").toLowerCase();
  const code = String(data?.code ?? "");
  if ((code === "000" || code === "0000") && (p === "delivered" || p === "success")) return { status: "completed", raw: data };
  if (p === "pending" || p === "processing") return { status: "pending", raw: data };
  return { status: "failed", raw: data };
}

export async function vtpassGetVariations(serviceID: string): Promise<{ source: "live" | "catalogue"; variations: Plan[] }> {
  assertVtpassConfigured();
  try {
    const data = await vtpassFetch(`service-variations?serviceID=${encodeURIComponent(serviceID)}`);
    const list: any[] = data?.content?.variations || data?.content?.variation || [];
    const pct = await effectiveMarkupPercent();
    const variations: Plan[] = list
      .map((v: any) => {
        const code = String(v.variation_code ?? v.code ?? "");
        const providerAmount = applyMarkup(Number(v.variation_amount ?? v.amount ?? 0), pct);
        const sellOverride = EXAM_SELL_PRICE_OVERRIDES[code];
        return {
          code,
          name: String(v.name ?? v.variation_code ?? ""),
          // Regulated education products: charge the correct customer total
          // (see EXAM_SELL_PRICE_OVERRIDES), never below live VTPass cost.
          amount: sellOverride ? Math.max(sellOverride, providerAmount) : providerAmount,
        };
      })
      .filter((v) => v.code && v.amount > 0);
    if (variations.length) return { source: "live", variations };
  } catch {
    /* fall through to catalogue */
  }
  return { source: "catalogue", variations: fallbackPlansForService(serviceID) };
}

/** Resolve the server-side price for a fixed-price plan (anti-tamper). */
export async function resolvePlanPrice(serviceID: string, variationCode?: string): Promise<Plan | null> {
  if (!variationCode) return null;
  const { variations } = await vtpassGetVariations(serviceID);
  const hit = variations.find((v) => v.code === variationCode);
  if (hit) return hit;
  const fb = fallbackPlansForService(serviceID).find((v) => v.code === variationCode);
  return fb ? { ...fb, amount: applyMarkup(fb.amount, await effectiveMarkupPercent()) } : null;
}

export async function vtpassVerifyMerchant(
  serviceID: string,
  billersCode: string,
  type?: string
): Promise<{ ok: boolean; customerName: string; address?: string; message: string; raw: any }> {
  assertVtpassConfigured();
  const payload: Record<string, any> = { serviceID, billersCode };
  if (type) payload.type = type;
  const data = await vtpassFetch("merchant-verify", { method: "POST", body: JSON.stringify(payload) });
  const content = data?.content && typeof data.content === "object" ? data.content : {};
  const providerError = typeof content.error === "string" && content.error.trim() ? content.error.trim() : "";
  const ok = String(data?.code ?? "") === "000" && !providerError;
  return {
    ok,
    customerName: ok ? String(content.Customer_Name || content.customer_name || data?.Customer_Name || data?.customer_name || "Verified customer") : "",
    address: content.Address || content.address || data?.Address || undefined,
    message: (serviceID === "jamb" && /could reach the provider to verify/i.test(providerError)
      ? "We couldn't verify this JAMB Profile Code. Please double-check the code and try again."
      : providerError) || String(data?.response_description || (ok ? "Verified" : "Verification failed")),
    raw: data,
  };
}
