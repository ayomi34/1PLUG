// Interswitch Quickteller Bills Payment / VAS API v5 — server-side ONLY.
// Docs: https://docs.interswitchgroup.com/docs/bills-payment-1
//
// Status: SANDBOX integration (built + tested against QA). Dormant in
// production until the owner's live credentials are configured:
//   INTERSWITCH_ENV=production
//   INTERSWITCH_CLIENT_ID / INTERSWITCH_CLIENT_SECRET  (from go-live email)
//   INTERSWITCH_TERMINAL_ID                            (issued at go-live)
//   INTERSWITCH_REFERENCE_PREFIX                       (issued at go-live)
// Sandbox defaults mirror the public test values in the docs
// (terminal 3PBL0001, prefix 1453) but credentials ALWAYS come from env.
//
// Flow: OAuth2 client-credentials token (Passport) → categories → billers
// → payment items (source of PaymentCode) → validate customer (when the
// biller requires it) → POST /Transactions → GET /Transactions?requestRef=
// Amounts are kobo strings ("10000" = NGN 100.00). requestReference max 20
// chars and must start with the issued prefix.
//
// Verified live against the Interswitch QA sandbox (token, categories,
// billers, items, validate, airtime + DAARSAT payments, status query).
// Notable sandbox/observed behaviours baked in below:
//  - Token expires_in was 899s in QA (docs say ~12h) — cache uses the
//    server-returned expires_in minus a buffer, never a hardcoded TTL.
//  - Failed payments return HTTP 417 WITH a JSON body whose ResponseCode
//    carries the real outcome — always parse the body, don't trust status.
//  - Query status is "Complete" in QA (docs say "Completed") — normalised.

export type InterswitchEnv = "sandbox" | "production";

export function interswitchEnv(): InterswitchEnv {
  return (process.env.INTERSWITCH_ENV || "sandbox").trim().toLowerCase() === "production"
    ? "production"
    : "sandbox";
}

export function interswitchBaseUrl(): string {
  const override = (process.env.INTERSWITCH_BASE_URL || "").trim().replace(/\/+$/, "");
  if (override) return override;
  return interswitchEnv() === "production"
    ? "https://orion.interswitchng.com/quicktellerservice/api/v5"
    : "https://qa.interswitchng.com/quicktellerservice/api/v5";
}

export function interswitchPassportUrl(): string {
  const override = (process.env.INTERSWITCH_PASSPORT_URL || "").trim().replace(/\/+$/, "");
  if (override) return override;
  // Sandbox host is documented; production host follows the same pattern —
  // confirm against the go-live credentials email (override env if needed).
  return interswitchEnv() === "production"
    ? "https://passport.interswitchng.com/passport/oauth/token"
    : "https://passport-sandbox.interswitchng.com/passport/oauth/token";
}

export function interswitchTerminalId(): string {
  const t = (process.env.INTERSWITCH_TERMINAL_ID || "").trim();
  if (t) return t;
  return interswitchEnv() === "sandbox" ? "3PBL0001" : "";
}

export function interswitchReferencePrefix(): string {
  const p = (process.env.INTERSWITCH_REFERENCE_PREFIX || "").trim();
  if (p) return p;
  return interswitchEnv() === "sandbox" ? "1453" : "";
}

export function interswitchConfig(): {
  configured: boolean;
  env: InterswitchEnv;
  baseUrl: string;
  passportUrl: string;
  terminalId: string;
  referencePrefix: string;
} {
  const clientId = (process.env.INTERSWITCH_CLIENT_ID || "").trim();
  const clientSecret = (process.env.INTERSWITCH_CLIENT_SECRET || "").trim();
  const terminalId = interswitchTerminalId();
  const referencePrefix = interswitchReferencePrefix();
  return {
    configured: !!(clientId && clientSecret && terminalId && referencePrefix),
    env: interswitchEnv(),
    baseUrl: interswitchBaseUrl(),
    passportUrl: interswitchPassportUrl(),
    terminalId,
    referencePrefix,
  };
}

// ---- OAuth token (cached; expires_in-driven) --------------------------------
let tokenCache: { token: string; expiresAt: number } | null = null;
let tokenInflight: Promise<string> | null = null;

async function fetchAccessToken(): Promise<string> {
  const cfg = interswitchConfig();
  const clientId = (process.env.INTERSWITCH_CLIENT_ID || "").trim();
  const clientSecret = (process.env.INTERSWITCH_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) {
    throw new Error("Interswitch credentials are not configured (INTERSWITCH_CLIENT_ID / INTERSWITCH_CLIENT_SECRET)");
  }
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const res = await fetch(cfg.passportUrl, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ scope: "profile", grant_type: "client_credentials" }).toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok || !data?.access_token) {
    const err: any = new Error(data?.error_description || data?.error || `Interswitch token request failed (HTTP ${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  const expiresIn = Number(data.expires_in) > 0 ? Number(data.expires_in) : 720;
  const ttlMs = Math.max(60_000, (expiresIn - 60) * 1000);
  tokenCache = { token: data.access_token, expiresAt: Date.now() + ttlMs };
  return data.access_token;
}

async function accessToken(force = false): Promise<string> {
  if (!force && tokenCache && tokenCache.expiresAt > Date.now()) return tokenCache.token;
  if (!tokenInflight) {
    tokenInflight = fetchAccessToken().finally(() => { tokenInflight = null; });
  }
  return tokenInflight;
}

// ---- HTTP helper -------------------------------------------------------------
// Parses the JSON body regardless of HTTP status: Interswitch reports real
// outcomes via ResponseCode (e.g. failed payments come back HTTP 417).
async function iswRequest(path: string, init?: { method?: string; body?: any; timeoutMs?: number }): Promise<{ status: number; data: any }> {
  const cfg = interswitchConfig();
  if (!cfg.configured) {
    throw new Error("Interswitch is not configured (set INTERSWITCH_CLIENT_ID, INTERSWITCH_CLIENT_SECRET, INTERSWITCH_TERMINAL_ID, INTERSWITCH_REFERENCE_PREFIX)");
  }
  const doFetch = async (token: string) => fetch(`${cfg.baseUrl}${path}`, {
    method: init?.method || "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      terminalId: cfg.terminalId,
      "Content-Type": "application/json",
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(init?.timeoutMs || 60000),
  });

  let res: Response;
  try {
    res = await doFetch(await accessToken());
  } catch (e: any) {
    // One retry on network-level failures (QA egress is intermittently
    // flaky: "fetch failed"); true timeouts are not retried.
    if (e?.name === "TimeoutError") throw e;
    tokenCache = null;
    await new Promise((r) => setTimeout(r, 800));
    res = await doFetch(await accessToken(true));
  }
  if (res.status === 401) {
    // Token rejected (expired early / revoked) — refresh once and retry.
    tokenCache = null;
    res = await doFetch(await accessToken(true));
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return { status: res.status, data };
}

function assertSuccess(status: number, data: any, what: string): any {
  const code = String(data?.ResponseCode || "");
  if (status >= 200 && status < 300 && (code === "90000" || code === "")) return data;
  const err: any = new Error(data?.ResponseDescription || data?.message || `${what} failed (HTTP ${status}, code ${code || "n/a"})`);
  err.status = status;
  err.responseCode = code;
  err.data = data;
  throw err;
}

// ---- Money helpers (NGN <-> kobo strings) ------------------------------------
export const nairaToKobo = (naira: number): string => String(Math.round(Number(naira) * 100));
export const koboToNaira = (kobo: number | string): number => Number(kobo || 0) / 100;

// Unique requestReference: prefix + timestamp + counter/random, max 20 chars.
let refCounter = 0;
export function iswMakeRequestReference(seed?: string): string {
  const prefix = interswitchReferencePrefix() || "1453";
  if (seed) {
    const clean = `${prefix}${seed.replace(/[^A-Za-z0-9]/g, "")}`;
    return clean.slice(0, 20);
  }
  refCounter = (refCounter + 1) % 1000;
  const rand = Math.floor(Math.random() * 1000).toString().padStart(3, "0");
  return `${prefix}${Date.now()}${refCounter.toString().padStart(3, "0")}${rand}`.slice(0, 20);
}

// ---- Catalogue: categories / billers / payment items -------------------------
export interface IswCategory { id: number; name: string; description: string }
export interface IswBiller {
  id: number; name: string; shortName: string; narration: string;
  customerField1: string; customerField2?: string; currencyCode: string;
  amountType: number; categoryId?: number; categoryName?: string;
}
export interface IswPaymentItem {
  id: string; name: string; billerName: string; paymentCode: string;
  amountKobo: string; isAmountFixed: boolean; itemFee: string; amountType: number;
}

// Catalogue responses change rarely — cache in-memory (10 min) to cut the
// slow QA catalogue latencies (and, later, live API calls) dramatically.
const catalogCache = new Map<string, { at: number; value: any }>();
const CATALOG_TTL_MS = 10 * 60 * 1000;
function catalogGet(key: string): any {
  const e = catalogCache.get(key);
  return e && Date.now() - e.at < CATALOG_TTL_MS ? e.value : undefined;
}
function catalogSet(key: string, value: any): any {
  catalogCache.set(key, { at: Date.now(), value });
  return value;
}

export async function iswGetCategories(): Promise<IswCategory[]> {
  const hit = catalogGet("cats");
  if (hit) return hit;
  const { status, data } = await iswRequest("/services/categories", { timeoutMs: 120000 });
  assertSuccess(status, data, "Get categories");
  return catalogSet("cats", (data?.BillerCategories || []).map((c: any) => ({
    id: Number(c.Id), name: String(c.Name || ""), description: String(c.Description || ""),
  })));
}

export async function iswGetBillers(categoryId?: number): Promise<IswBiller[]> {
  const cacheKey = `billers:${categoryId ?? "all"}`;
  const hit = catalogGet(cacheKey);
  if (hit) return hit;
  const path = categoryId ? `/services?categoryId=${encodeURIComponent(String(categoryId))}` : "/services";
  const { status, data } = await iswRequest(path, { timeoutMs: 120000 });
  assertSuccess(status, data, "Get billers");
  const out: IswBiller[] = [];
  for (const cat of data?.BillerList?.Category || []) {
    for (const b of cat?.Billers || []) {
      out.push({
        id: Number(b.Id),
        name: String(b.Name || ""),
        shortName: String(b.ShortName || ""),
        narration: String(b.Narration || ""),
        customerField1: String(b.CustomerField1 || ""),
        customerField2: b.CustomerField2 ? String(b.CustomerField2) : undefined,
        currencyCode: String(b.CurrencyCode || "566"),
        amountType: Number(b.AmountType ?? 0),
        categoryId: b.CategoryId != null ? Number(b.CategoryId) : cat?.Id != null ? Number(cat.Id) : undefined,
        categoryName: b.CategoryName || cat?.Name || undefined,
      });
    }
  }
  return catalogSet(cacheKey, out);
}

export async function iswGetPaymentItems(billerId: number): Promise<IswPaymentItem[]> {
  const cacheKey = `items:${billerId}`;
  const hit = catalogGet(cacheKey);
  if (hit) return hit;
  const { status, data } = await iswRequest(`/services/options?serviceid=${encodeURIComponent(String(billerId))}`, { timeoutMs: 120000 });
  assertSuccess(status, data, "Get payment items");
  return catalogSet(cacheKey, (data?.PaymentItems || []).map((i: any) => ({
    id: String(i.Id ?? ""),
    name: String(i.Name || ""),
    billerName: String(i.BillerName || ""),
    paymentCode: String(i.PaymentCode || ""),
    amountKobo: String(i.Amount ?? "0"),
    isAmountFixed: i.IsAmountFixed === true,
    itemFee: String(i.ItemFee ?? "0"),
    amountType: Number(i.AmountType ?? 0),
  })));
}

// ---- Customer validation ------------------------------------------------------
export interface IswValidateResult {
  success: boolean;
  responseCode: string;
  responseDescription: string;
  fullName: string;
  amountKobo: string;
  amountType: number;
  surchargeKobo: string;
  raw: any;
}

export async function iswValidateCustomer(input: {
  paymentCode: string;
  customerId: string;
  amountKobo?: string;
  withDetails?: boolean;
}): Promise<IswValidateResult> {
  const cfg = interswitchConfig();
  const customer: Record<string, any> = {
    PaymentCode: String(input.paymentCode),
    CustomerId: String(input.customerId),
    WithDetails: input.withDetails !== false,
  };
  if (input.amountKobo) customer.Amount = String(input.amountKobo);
  const { data } = await iswRequest("/Transactions/validatecustomers", {
    method: "POST",
    body: { customers: [customer], TerminalId: cfg.terminalId },
  });
  const c = (data?.Customers || [])[0] || {};
  const code = String(c.ResponseCode || data?.ResponseCode || "");
  return {
    success: code === "90000",
    responseCode: code,
    responseDescription: String(c.ResponseDescription || data?.ResponseDescription || ""),
    fullName: String(c.FullName || ""),
    amountKobo: String(c.Amount ?? "0"),
    amountType: Number(c.AmountType ?? 0),
    surchargeKobo: String(c.Surcharge ?? "0"),
    raw: c,
  };
}

// ---- Payment -------------------------------------------------------------------
export interface IswPayResult {
  success: boolean;
  responseCode: string;
  responseDescription: string;
  transactionRef: string;
  requestReference: string;
  rechargePin: string;
  additionalInfo: Record<string, any> | string;
  approvedAmountKobo: string;
  raw: any;
}

export async function iswPayBill(input: {
  paymentCode: string;
  customerId: string;
  customerMobile: string;
  customerEmail?: string;
  customerName?: string;
  amountKobo: string;
  requestReference?: string;
  additionalInfo?: string;
}): Promise<IswPayResult> {
  const requestReference = (input.requestReference || iswMakeRequestReference()).slice(0, 20);
  const body: Record<string, any> = {
    paymentCode: String(input.paymentCode),
    customerId: String(input.customerId),
    customerMobile: String(input.customerMobile),
    amount: String(input.amountKobo),
    requestReference,
  };
  if (input.customerEmail) body.customerEmail = input.customerEmail;
  if (input.customerName) body.customerName = input.customerName;
  if (input.additionalInfo) body.additionalInfo = input.additionalInfo;

  // QA payments can take >30s — allow up to 120s (status is always
  // re-checked via iswQueryTransaction before any retry/refund decision).
  const { data } = await iswRequest("/Transactions", { method: "POST", body, timeoutMs: 120000 });
  const code = String(data?.ResponseCode || "");
  return {
    success: code === "90000",
    responseCode: code,
    responseDescription: String(data?.ResponseDescription || ""),
    transactionRef: String(data?.TransactionRef || ""),
    requestReference,
    rechargePin: String(data?.RechargePIN || ""),
    additionalInfo: data?.AdditionalInfo ?? {},
    approvedAmountKobo: String(data?.ApprovedAmount ?? ""),
    raw: data,
  };
}

// ---- Status query ---------------------------------------------------------------
export type IswTxStatusKind = "completed" | "pending" | "failed" | "reversed" | "unknown";

export async function iswQueryTransaction(requestRef: string): Promise<{
  status: IswTxStatusKind;
  rawStatus: string;
  responseCode: string;
  transactionRef: string;
  raw: any;
}> {
  const { data } = await iswRequest(`/Transactions?requestRef=${encodeURIComponent(requestRef)}`);
  // QA returns PascalCase fields; docs show camelCase — accept both.
  const rawStatus = String(data?.Status ?? data?.status ?? "");
  const lower = rawStatus.toLowerCase();
  const status: IswTxStatusKind =
    lower === "completed" || lower === "complete" || lower === "successful" || lower === "success"
      ? "completed"
      : lower === "pending" || lower === "open" || lower === "processing"
        ? "pending"
        : lower === "failed" || lower === "failure"
          ? "failed"
          : lower === "reversed"
            ? "reversed"
            : "unknown";
  return {
    status,
    rawStatus,
    responseCode: String(data?.TransactionResponseCode ?? data?.transactionResponseCode ?? data?.ResponseCode ?? ""),
    transactionRef: String(data?.TransactionRef ?? data?.transactionRef ?? ""),
    raw: data,
  };
}

// Common response codes (docs: Response Codes). 90000 = success.
export const ISW_RESPONSE_CODES: Record<string, string> = {
  "90000": "Success",
  "90001": "Invalid customer ID",
  "90002": "Customer not found",
  "90003": "Invalid amount",
  "90004": "Insufficient funds",
  "90005": "Duplicate transaction",
  "90006": "Service unavailable",
  "90007": "Invalid payment code",
  "90008": "Validation failed",
};
