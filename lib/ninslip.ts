// ninslip.com developer API (https://api.ninslip.com) — Bearer token auth.
// Server-side ONLY: the token must never reach the browser.
//
// ninslip.com and slip.com.ng are the same operator/account system (verified
// live 2026-12-26: the SLIP_API_TOKEN issued on slip.com.ng is accepted by
// api.ninslip.com and returns the same user_id/balance). The PDF-generating
// endpoints, however, only exist on the ninslip domain:
//
//   POST /nin-slip/    { nin, slip_type }   -> { status, data:{...},
//                                               slip:{ file_name, mime_type, pdf_base64 } }
//   POST /phone-slip/  { phone, slip_type } -> same shape
//
// slip_type values: "Information Slip" | "Regular Slip" | "Standard Slip" |
// "Premium Slip" — the returned PDF is the ready-to-print NIMC-style slip
// (Regular = classic NINS layout w/ photo; Standard/Premium = digital slip
// front + disclaimer back), which the dashboard hands to the customer as a
// direct download. Costs probed live via the 402 pre-check and confirmed on
// successful generations: ₦120 flat per slip by NIN, ₦180 flat by phone.
import type { MzIdentityRecord, MzNinSlipOutcome } from "./mztelecoms";

export function ninslipBaseUrl(): string {
  return (process.env.NINSLIP_BASE_URL || "https://api.ninslip.com").replace(/\/+$/, "");
}

/** Shared account with slip.com.ng: NINSLIP_API_TOKEN wins, else SLIP_API_TOKEN. */
export function ninslipToken(): string {
  return (process.env.NINSLIP_API_TOKEN || process.env.SLIP_API_TOKEN || "").trim();
}

export function ninslipConfig(): { live: boolean; base: string } {
  return { live: !!ninslipToken(), base: ninslipBaseUrl() };
}

const SLIP_TYPE_LABELS: Record<string, string> = {
  information: "Information Slip",
  regular: "Regular Slip",
  standard: "Standard Slip",
  premium: "Premium Slip",
};

function ninslipHeaders(): Record<string, string> {
  const token = ninslipToken();
  if (!token) throw new Error("ninslip.com API token is not configured (SLIP_API_TOKEN)");
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Accept: "application/json",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  };
}

function pickStr(obj: any, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = obj?.[k];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 300);
    if (typeof v === "number") return String(v);
  }
  return undefined;
}

/**
 * Generate a printable PDF NIN slip via ninslip.com. On success the outcome
 * carries `pdfBase64` (returned to the purchasing customer only — never
 * stored in the transaction record) plus the verified record for display.
 */
export async function ninslipGenerateSlip(input: {
  idNumber: string;
  method: "nin" | "pnv";
  slipValue: string;
}): Promise<MzNinSlipOutcome> {
  const slipType = SLIP_TYPE_LABELS[input.slipValue] || "Regular Slip";
  const byPhone = input.method === "pnv";
  const endpoint = byPhone ? "/phone-slip/" : "/nin-slip/";
  const body = byPhone
    ? { phone: input.idNumber, slip_type: slipType }
    : { nin: input.idNumber, slip_type: slipType };

  let status = 0;
  let data: any = null;
  try {
    const res = await fetch(`${ninslipBaseUrl()}${endpoint}`, {
      method: "POST",
      headers: ninslipHeaders(),
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(60000),
    });
    status = res.status;
    const text = await res.text();
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  } catch (e: any) {
    return { status: "failed", message: e?.message || "ninslip.com slip request failed", raw: null };
  }

  const msg = String(data?.message || data?.msg || "");
  if (status < 200 || status >= 300) {
    return {
      status: "failed",
      message: msg || `NIN slip generation is unavailable right now (provider error ${status}). Please try again later.`,
      raw: data,
    };
  }

  const slip = data?.slip && typeof data.slip === "object" ? data.slip : {};
  const pdfBase64 = typeof slip.pdf_base64 === "string" ? slip.pdf_base64.replace(/\s/g, "") : "";
  const explicitOk = data?.status === true || data?.status === "true" || data?.status === "success";
  if (!explicitOk || !pdfBase64 || pdfBase64.length < 100) {
    return { status: "failed", message: msg || "NIN slip generation failed — no slip returned", raw: data };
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

  const rawName = pickStr(slip, "file_name", "filename") || "";
  const safeName = rawName.replace(/[^\w.\-]+/g, "-").slice(0, 120);
  const pdfFileName = safeName && /\.pdf$/i.test(safeName)
    ? safeName
    : `${slipType.replace(/\s+/g, "-")}-${input.idNumber}.pdf`;

  return {
    status: "completed",
    message: msg || "NIN Slip generated successfully",
    transId: pickStr(data, "reportID", "reportId", "transID", "transaction_id", "reference"),
    pdfBase64,
    pdfFileName,
    record,
    raw: data,
  };
}
