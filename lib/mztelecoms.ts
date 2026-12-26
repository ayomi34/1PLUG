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
      if (/(token|purchased_code|pin)/i.test(k) && (typeof val === "string" || typeof val === "number") && String(val).trim()) return String(val);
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

/** Exam PINs via MZ POST /exam/ — now the only exam route (VTpass retired).
 *  MZ's endpoint has returned HTTP 500 on probes, so failures surface as
 *  clean errors and the caller refunds the wallet. */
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

// ---- Identity verification (NIN / BVN) -------------------------------------
// Live probes (Dec 2026): POST /nin/ and POST /bvn/ with JSON
// {"nin"|"bvn": "<11 digits>", "consent": true}. Without boolean consent:true
// MZ replies "Consent Not Found". With it, MZ attempts the lookup but
// currently crashes with HTTP 500 (empty body) — like /exam/. Callers must
// treat that as "unavailable" and fall back to manual KYC review; when MZ
// fixes the endpoints, found records can auto-verify. The success payload
// shape is undocumented, so parsing is defensive and keeps only small
// identity fields (never photos / base64 images).
export interface MzIdentityRecord {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  fullName?: string;
  dob?: string;
  gender?: string;
  phone?: string;
  address?: string;
  state?: string;
  lga?: string;
}

export interface MzIdentityOutcome {
  outcome: "found" | "not_found" | "unavailable";
  message: string;
  record?: MzIdentityRecord;
  raw: any;
}

const IDENTITY_FIELD_PATTERNS: [keyof MzIdentityRecord, RegExp][] = [
  ["firstName", /^(first_?name|fname|first)$/i],
  ["lastName", /^(last_?name|surname|family_?name|lname)$/i],
  ["fullName", /^(full_?name|fullname|name)$/i],
  ["dob", /^(dob|date_?of_?birth|birth_?date)$/i],
  ["gender", /^gender$/i],
  ["phone", /^(phone|phone_?number|mobile)$/i],
  ["middleName", /^(middle_?name|middlename|other_?names?)$/i],
  ["address", /^address$/i],
  ["state", /^state$/i],
  ["lga", /^lga$/i],
];

function extractIdentityRecord(v: any, depth = 0): MzIdentityRecord {
  const out: MzIdentityRecord = {};
  if (!v || depth > 4 || typeof v !== "object") return out;
  for (const [k, val] of Object.entries(v)) {
    if (/(photo|image|base64|picture|avatar)/i.test(k)) continue;
    for (const [field, re] of IDENTITY_FIELD_PATTERNS) {
      if (!out[field] && re.test(k) && (typeof val === "string" || typeof val === "number")) {
        const s = String(val).trim();
        if (s && s.length <= 120) out[field] = s;
      }
    }
    if (val && typeof val === "object") {
      const inner = extractIdentityRecord(val, depth + 1);
      for (const [field] of IDENTITY_FIELD_PATTERNS) {
        if (!out[field] && inner[field]) out[field] = inner[field];
      }
    }
  }
  return out;
}

async function mzVerifyIdentity(kind: "nin" | "bvn", value: string): Promise<MzIdentityOutcome> {
  let status = 0;
  let data: any = null;
  try {
    const res = await fetch(`${mzBaseUrl()}${kind === "nin" ? "/nin/" : "/bvn/"}`, {
      method: "POST",
      headers: mzHeaders(),
      body: JSON.stringify({ [kind]: value, consent: true }),
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
    status = res.status;
    const text = await res.text();
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  } catch (e: any) {
    return { outcome: "unavailable", message: e?.message || "MZ verification request failed", raw: null };
  }
  if (status < 200 || status >= 300) {
    return { outcome: "unavailable", message: `MZ ${kind.toUpperCase()} verification unavailable (HTTP ${status})`, raw: data };
  }
  // A paid lookup may have debited the float — refresh the cached balance.
  mzInvalidateBalanceCache();
  const record = extractIdentityRecord(data);
  const hasRecord = !!(record.firstName || record.lastName || record.fullName);
  const msg = String(data?.message || data?.msg || data?.response || "");
  if (!hasRecord) {
    if (/not found|no record|does not exist|invalid/i.test(msg)) {
      return { outcome: "not_found", message: msg || `${kind.toUpperCase()} not found`, raw: data };
    }
    return { outcome: "unavailable", message: msg || "MZ returned no identity record", raw: data };
  }
  return { outcome: "found", message: msg || "Identity record found", record, raw: data };
}

export const mzVerifyNin = (nin: string) => mzVerifyIdentity("nin", nin);
export const mzVerifyBvn = (bvn: string) => mzVerifyIdentity("bvn", bvn);

/** Order-insensitive name comparison: every token of the smaller name set
 *  must appear in the other (one differing token is tolerated). */
export function mzNamesMatch(submitted: string, record: MzIdentityRecord): boolean {
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z ]/g, " ").split(/\s+/).filter(Boolean);
  const user = new Set(norm(submitted));
  const rec = new Set(norm([record.fullName || "", record.firstName || "", record.lastName || ""].join(" ")));
  if (!user.size || !rec.size) return false;
  const overlap = [...user].filter((t) => rec.has(t)).length;
  return overlap >= Math.min(user.size, rec.size) - 1 && overlap >= 1;
}

// ---- NIN slip purchase (paid ID verification, MZ-style) --------------------
// Mirrors MZ Telecoms' own Verify NIN form (app.mztelecoms.com.ng):
// method = BY NIN ("nin") or BY PHONE NUMBER ("pnv"), slip = logo|regular|
// standard|premium, consent acknowledgment required. MZ's web backend answers
// {status:true, transID, data, slip, pdf, search}; the developer API /nin/
// currently 500s on lookups, so callers must fail+refund on !completed —
// the purchase route does exactly that. Parsing is defensive either way.
export interface MzNinSlipOutcome {
  status: "completed" | "failed";
  message: string;
  transId?: string;
  slip?: string;
  /** Direct slip/PDF URL when MZ returns one (http links only). */
  slipUrl?: string;
  /** Base64 PDF slip when the provider generates one (ninslip.com). */
  pdfBase64?: string;
  /** Suggested download filename for pdfBase64. */
  pdfFileName?: string;
  record?: MzIdentityRecord;
  raw: any;
}

function findShortString(v: any, re: RegExp, depth = 0): string | undefined {
  if (!v || depth > 4 || typeof v !== "object") return undefined;
  for (const [k, val] of Object.entries(v)) {
    if (re.test(k) && (typeof val === "string" || typeof val === "number")) {
      const s = String(val).trim();
      if (s && s.length <= 300) return s;
    }
  }
  for (const val of Object.values(v)) {
    const hit = findShortString(val, re, depth + 1);
    if (hit) return hit;
  }
  return undefined;
}

export async function mzVerifyNinSlip(input: {
  idNumber: string;
  method: "nin" | "pnv";
  slipMzValue: string;
}): Promise<MzNinSlipOutcome> {
  let status = 0;
  let data: any = null;
  try {
    const res = await fetch(`${mzBaseUrl()}/nin/`, {
      method: "POST",
      headers: mzHeaders(),
      body: JSON.stringify({
        nin: input.idNumber,
        idNumber: input.idNumber,
        ...(input.method === "pnv" ? { phone: input.idNumber } : {}),
        network: input.method,
        slip: input.slipMzValue,
        consent: true,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(45000),
    });
    status = res.status;
    const text = await res.text();
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  } catch (e: any) {
    return { status: "failed", message: e?.message || "MZ NIN verification request failed", raw: null };
  }
  // MZ may debit the float for a check whether it passes or fails.
  mzInvalidateBalanceCache();
  if (status < 200 || status >= 300) {
    return { status: "failed", message: `NIN verification is unavailable right now (MZ error ${status}). Please try again later.`, raw: data };
  }
  const record = extractIdentityRecord(data);
  const hasRecord = !!(record.firstName || record.lastName || record.fullName || record.address);
  const explicitOk = data?.status === true || data?.status === "true" || data?.status === "success";
  const msg = String(data?.message || data?.msg || data?.response || "");
  if (!explicitOk && !hasRecord) {
    return { status: "failed", message: msg || "NIN verification failed — no record returned", raw: data };
  }
  const transId = findShortString(data, /^(transid|trans_id|transactionid|transaction_id|reportid|report_id)$/i);
  const slip = findShortString(data, /^slip$/i);
  let slipUrl = findShortString(data, /^(slip_?url|pdf_?url|pdf|url|link)$/i);
  if (slipUrl && !/^https?:\/\//i.test(slipUrl)) slipUrl = undefined;
  if (!slipUrl && slip && transId) {
    // Same printable-slip URL MZ's own web app builds after a verification:
    // https://app.mztelecoms.com.ng/slips/nin/<slip>/?reportID=<transID>
    slipUrl = `https://app.mztelecoms.com.ng/slips/nin/${encodeURIComponent(slip)}/?reportID=${encodeURIComponent(transId)}`;
  }
  return {
    status: "completed",
    message: msg || "NIN verified successfully",
    transId,
    slip,
    slipUrl,
    record: hasRecord ? record : undefined,
    raw: data,
  };
}
