// slip.com.ng developer API (https://api.slip.com.ng) — Bearer token auth.
// Server-side ONLY: the token must never reach the browser.
// Used as the fallback NIN-lookup provider behind MZ Telecoms (whose /nin/
// endpoint currently returns HTTP 500s). Dormant until SLIP_API_TOKEN is set.
//
// Contract (https://slip.com.ng/documentation.php):
//   POST /nin/    { number } -> { status:"success", reportID, message, data:{...} }
//   POST /phone/  { number } -> same shape (lookup by linked phone number)
//   GET  /getbalance/        -> { status, user_id, balance }
// Data fields are snake_case (firstname, surname, birthdate, telephoneno,
// residence_address/state/lga, gender, nin, photo). Parsing is defensive and
// deliberately drops the base64 photo, mirroring the MZ client policy.
import type { MzIdentityRecord, MzNinSlipOutcome } from "./mztelecoms";

export function slipBaseUrl(): string {
  return (process.env.SLIP_BASE_URL || "https://api.slip.com.ng").replace(/\/+$/, "");
}

export function slipConfig(): { live: boolean; base: string } {
  return { live: !!(process.env.SLIP_API_TOKEN || "").trim(), base: slipBaseUrl() };
}

function slipHeaders(auth = true): Record<string, string> {
  const token = (process.env.SLIP_API_TOKEN || "").trim();
  if (!token) throw new Error("slip.com.ng API token is not configured (SLIP_API_TOKEN)");
  return {
    Authorization: `Bearer ${token}`,
    ...(auth ? { "Content-Type": "application/json" } : {}),
    Accept: "application/json",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  };
}

export async function slipBalance(): Promise<number | null> {
  try {
    const res = await fetch(`${slipBaseUrl()}/getbalance/`, {
      headers: slipHeaders(false),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return null;
    const data: any = await res.json().catch(() => null);
    const v = Number(data?.balance);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

function pickStr(obj: any, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = obj?.[k];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 300);
    if (typeof v === "number") return String(v);
  }
  return undefined;
}

/** First http(s) URL found under a slip/pdf/url-ish key (depth-limited). */
function findSlipUrl(v: any, depth = 0): string | undefined {
  if (!v || depth > 3 || typeof v !== "object") return undefined;
  for (const [k, val] of Object.entries(v)) {
    if (/slip|pdf|download|url/i.test(k) && typeof val === "string" && /^https?:\/\//i.test(val)) {
      return val.slice(0, 600);
    }
  }
  for (const val of Object.values(v)) {
    const hit = findSlipUrl(val, depth + 1);
    if (hit) return hit;
  }
  return undefined;
}

export async function slipVerifyNin(input: {
  idNumber: string;
  method: "nin" | "pnv";
}): Promise<MzNinSlipOutcome> {
  let status = 0;
  let data: any = null;
  try {
    const res = await fetch(`${slipBaseUrl()}${input.method === "pnv" ? "/phone/" : "/nin/"}`, {
      method: "POST",
      headers: slipHeaders(),
      body: JSON.stringify({ number: input.idNumber }),
      cache: "no-store",
      signal: AbortSignal.timeout(45000),
    });
    status = res.status;
    const text = await res.text();
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  } catch (e: any) {
    return { status: "failed", message: e?.message || "slip.com.ng NIN verification request failed", raw: null };
  }

  if (status < 200 || status >= 300) {
    return { status: "failed", message: `NIN verification is unavailable right now (provider error ${status}). Please try again later.`, raw: data };
  }

  const d = data?.data && typeof data.data === "object" ? data.data : {};
  const record: MzIdentityRecord = {};
  const first = pickStr(d, "firstname", "first_name", "firstName");
  const middle = pickStr(d, "middlename", "middle_name", "middleName");
  const last = pickStr(d, "surname", "lastname", "last_name", "lastName");
  if (first) record.firstName = first;
  if (middle) record.middleName = middle;
  if (last) record.lastName = last;
  const full = pickStr(d, "fullname", "full_name", "fullName");
  if (full) record.fullName = full;
  else if (first || last) record.fullName = [first, middle, last].filter(Boolean).join(" ");
  const dob = pickStr(d, "birthdate", "birth_date", "dob", "date_of_birth");
  if (dob) record.dob = dob;
  const gender = pickStr(d, "gender");
  if (gender) record.gender = gender;
  const phone = pickStr(d, "telephoneno", "telephone_no", "phone", "phonenumber", "phone_number");
  if (phone) record.phone = phone;
  const address = pickStr(d, "residence_address", "address");
  if (address) record.address = address;
  const state = pickStr(d, "residence_state", "state");
  if (state) record.state = state;
  const lga = pickStr(d, "residence_lga", "lga");
  if (lga) record.lga = lga;

  const hasRecord = !!(record.firstName || record.lastName || record.fullName || record.address);
  const explicitOk = data?.status === true || data?.status === "true" || data?.status === "success";
  const msg = String(data?.message || data?.msg || "");
  if (!explicitOk && !hasRecord) {
    return { status: "failed", message: msg || "NIN verification failed — no record returned", raw: data };
  }
  if (!hasRecord) {
    return { status: "failed", message: msg || "NIN verification returned no identity record", raw: data };
  }

  const transId = pickStr(data, "reportID", "reportId", "transID", "transaction_id", "reference");
  return {
    status: "completed",
    message: msg || "ID Verified Successfully",
    transId,
    slipUrl: findSlipUrl(data),
    record,
    raw: data,
  };
}
