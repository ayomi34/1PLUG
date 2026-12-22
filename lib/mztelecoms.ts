// MZ Telecoms developer API (https://mztecoms.readme.io)
// Base: https://api.mztelecoms.com.ng — single Bearer API-key auth.
// Server-side ONLY: the key must never reach the browser.
export function mzBaseUrl(): string {
  return (process.env.MZ_BASE_URL || "https://api.mztelecoms.com.ng").replace(/\/+$/, "");
}

export function mzConfig(): { live: boolean; base: string } {
  const key = (process.env.MZ_API_KEY || process.env.MZ_API_TOKEN || "").trim();
  return { live: !!key, base: mzBaseUrl() };
}

function mzHeaders(): Record<string, string> {
  const key = (process.env.MZ_API_KEY || process.env.MZ_API_TOKEN || "").trim();
  if (!key) throw new Error("MZ Telecoms API key is not configured (MZ_API_KEY)");
  return {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    Accept: "application/json",
    // MZ's Cloudflare blocks bot/default signatures (e.g. python-urllib);
    // a normal browser UA passes. Node's default UA also passed testing.
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  };
}

export async function mzPost(path: string, body: Record<string, any>): Promise<any> {
  const res = await fetch(`${mzBaseUrl()}${path}`, {
    method: "POST",
    headers: mzHeaders(),
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err: any = new Error(data?.message || data?.error || `MZ API HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function mzGet(path: string): Promise<any> {
  const res = await fetch(`${mzBaseUrl()}${path}`, {
    method: "GET",
    headers: mzHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    const err: any = new Error(data?.message || data?.error || `MZ API HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// ---- Wallet balance (GET /user/) with a 60s cache -------------------------
let balanceCache: { value: number; at: number } | null = null;
export function mzInvalidateBalanceCache(): void { balanceCache = null; }

/** Current MZ wallet balance in NGN, or null when it can't be read. */
export async function mzBalance(): Promise<number | null> {
  const now = Date.now();
  if (balanceCache && now - balanceCache.at < 60_000) return balanceCache.value;
  try {
    const data = await mzGet("/user/");
    const v = Number(data?.balance);
    if (Number.isFinite(v)) {
      balanceCache = { value: v, at: now };
      return v;
    }
  } catch { /* fall back to stale cache / null */ }
  return balanceCache?.value ?? null;
}

export function mzLowBalanceThreshold(): number {
  const n = Number(process.env.MZ_LOW_BALANCE_THRESHOLD_NGN || 2000);
  return Number.isFinite(n) && n > 0 ? n : 2000;
}

export async function mzIsLowBalance(): Promise<boolean> {
  if (!mzConfig().live) return false;
  const b = await mzBalance();
  return b !== null && b < mzLowBalanceThreshold();
}

let lastLowWarnAt = 0;
/** Server-log warning (throttled to 10 min) when the MZ float runs low. */
export async function mzWarnIfLowBalance(): Promise<void> {
  if (!mzConfig().live) return;
  const b = await mzBalance();
  if (b === null || b >= mzLowBalanceThreshold()) return;
  const now = Date.now();
  if (now - lastLowWarnAt < 600_000) return;
  lastLowWarnAt = now;
  console.warn(
    `[mz] LOW BALANCE: MZ wallet is ₦${b.toFixed(2)} (threshold ₦${mzLowBalanceThreshold()}). ` +
    `Top up MZ Telecoms — purchases will fall back to VTpass until then.`
  );
}

// Documented endpoints (mztecoms.readme.io/reference)
export const mzAirtime = (body: Record<string, any>) => mzPost("/topup/", body);
export const mzData = (body: Record<string, any>) => mzPost("/data/", body);
export const mzCable = (body: Record<string, any>) => mzPost("/cable/", body);
export const mzBill = (body: Record<string, any>) => mzPost("/bill/", body);
// NOTE: docs say /exams/ but the live route is /exam/ (and currently 500s on
// probe payloads — treat MZ exams as unavailable until MZ fixes it).
export const mzExam = (body: Record<string, any>) => mzPost("/exam/", body);
// NOTE: documented verify endpoints (/validate/iuc/, /validate/meter/)
// currently return 404 on the live API (docs are outdated) — not usable yet.
export const mzVerifyIuc = (body: Record<string, any>) => mzPost("/validate/iuc/", body);
export const mzVerifyMeter = (body: Record<string, any>) => mzPost("/validate/meter/", body);

export interface MzOutcome {
  status: "completed" | "failed";
  providerStatus: string;
  providerCode: string;
  message: string;
  token?: string;
  pin?: string;
  serial?: string;
  raw: any;
}

function findToken(v: any, depth = 0): string | undefined {
  if (!v || depth > 4) return undefined;
  if (typeof v === "object") {
    for (const [k, val] of Object.entries(v)) {
      if (/(token|purchased_code)/i.test(k) && (typeof val === "string" || typeof val === "number") && String(val).trim()) return String(val);
    }
    for (const val of Object.values(v)) {
      const hit = findToken(val, depth + 1);
      if (hit) return hit;
    }
  }
  return undefined;
}

function mzOutcome(data: any): MzOutcome {
  const ok = data?.status === true || data?.status === "true";
  if (ok) mzInvalidateBalanceCache();
  return {
    status: ok ? "completed" : "failed",
    providerStatus: String(data?.response || data?.message || ""),
    providerCode: ok ? "000" : "MZ_ERROR",
    message: String(data?.message || (ok ? "Delivered successfully" : "MZ Telecoms purchase failed")),
    token: findToken(data),
    raw: data,
  };
}

/** Airtime via MZ POST /topup/ — schema confirmed by live ₦50 test purchase. */
export async function mzVendAirtime(input: { phone: string; network: string; amount: number }): Promise<MzOutcome> {
  const data = await mzPost("/topup/", { phone: input.phone, network: input.network, amount: input.amount, bypass: true });
  return mzOutcome(data);
}

/** Electricity via MZ POST /bill/ — schema confirmed by validation errors;
 *  success/token format not yet test-confirmed (needs a ₦500+ test), so this
 *  is prepared but not wired into purchases yet. */
export async function mzVendBill(input: { meter: string; provider: string; type: string; amount: number }): Promise<MzOutcome> {
  const data = await mzPost("/bill/", { meter: input.meter, provider: input.provider, type: input.type, amount: input.amount, bypass: true });
  return mzOutcome(data);
}

export async function mzVendData(input: { network: string; plan: string; mobile: string }): Promise<MzOutcome> {
  const data = await mzPost("/data/", { network: input.network, plan: input.plan, mobile: input.mobile, bypass: true });
  return mzOutcome(data);
}

export async function mzVendCable(input: { cable: string; plan: string; iuc: string }): Promise<MzOutcome> {
  const data = await mzPost("/cable/", { cable: input.cable, plan: input.plan, iuc: input.iuc, bypass: true });
  return mzOutcome(data);
}

/** Prepared only: MZ's exam endpoint currently returns HTTP 500, so exams
 *  stay on VTpass until MZ fixes /exam/. */
export async function mzVendExam(input: { exam: string; quantity: number }): Promise<MzOutcome> {
  const data = await mzPost("/exam/", { exam: input.exam, quantity: input.quantity, bypass: true });
  return mzOutcome(data);
}

// ---- Provider / plan mappings (validated by live probes) -------------------
// Electricity: MZ accepts these provider IDs (same as our VTpass serviceIDs).
// ibadan-electric (IBEDC) and aba-electric (ABA) are NOT sold by MZ — those
// discos stay on VTpass automatically.
export const MZ_BILL_PROVIDERS: Record<string, string> = {
  "ikeja-electric": "ikeja-electric",
  "eko-electric": "eko-electric",
  "abuja-electric": "abuja-electric",
  "benin-electric": "benin-electric",
  "portharcourt-electric": "portharcourt-electric",
  "kaduna-electric": "kaduna-electric",
  "kano-electric": "kano-electric",
  "enugu-electric": "enugu-electric",
  "jos-electric": "jos-electric",
};

// Data / cable MZ plan matching lives in lib/mz-plans.ts (name-based).
