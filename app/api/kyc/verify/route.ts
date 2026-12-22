// POST /api/kyc/verify — server-side identity verification via MZ Telecoms.
// Body: { legalName, dob, idType: "nin"|"bvn", idNumber, consent: true }
// The MZ API key is server-only, so checks never run in the browser:
//   MZ record + name/DOB match  -> KYC auto-verified
//   MZ record but details differ -> pending (manual admin review)
//   MZ says number not found     -> rejected (user can correct & resubmit)
//   MZ unavailable (currently HTTP 500 on /nin/ & /bvn/) -> pending (manual)
// Manual review remains the safety net in every non-match case.
import { NextResponse } from "next/server";
import { supabaseAdmin, getUserFromRequest } from "@/lib/supabase";
import {
  mzConfig,
  mzVerifyNin,
  mzVerifyBvn,
  mzNamesMatch,
  type MzIdentityOutcome,
} from "@/lib/mztelecoms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RECHECK_GUARD_MS = 10 * 60 * 1000;

function dobMatch(submittedDob: string, recordDob?: string): boolean | null {
  if (!recordDob) return null;
  const norm = (s: string) => {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  };
  const a = norm(submittedDob);
  const b = norm(recordDob);
  if (!a || !b) return null;
  return a === b;
}

export async function POST(req: Request) {
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Accounts are not configured on the server yet." }, { status: 503 });
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const legalName = String(body.legalName || "").trim();
  const dob = String(body.dob || "").trim().slice(0, 10);
  const idType = String(body.idType || "").toLowerCase() === "nin" ? "nin" : String(body.idType || "").toLowerCase() === "bvn" ? "bvn" : "";
  const idNumber = String(body.idNumber || "").replace(/\D/g, "");

  if (body.consent !== true) {
    return NextResponse.json({ error: "Please tick the consent box so we can verify your BVN/NIN." }, { status: 400 });
  }
  if (legalName.length < 3) {
    return NextResponse.json({ error: "Enter your full legal name (as on your BVN/NIN)." }, { status: 400 });
  }
  const dobDate = new Date(`${dob}T00:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(dobDate.getTime()) || dobDate.getTime() > Date.now() || dobDate.getFullYear() < 1900) {
    return NextResponse.json({ error: "Enter a valid date of birth." }, { status: 400 });
  }
  if (!idType) {
    return NextResponse.json({ error: "Select whether you are verifying with BVN or NIN." }, { status: 400 });
  }
  if (!/^\d{11}$/.test(idNumber)) {
    return NextResponse.json({ error: `Enter a valid 11-digit ${idType.toUpperCase()}.` }, { status: 400 });
  }

  const typeLabel = idType.toUpperCase();
  const nowIso = new Date().toISOString();

  const { data: existing } = await admin
    .from("kyc_verifications")
    .select("status,id_type,id_number,provider_status,provider_checked_at")
    .eq("user_id", user.id)
    .maybeSingle();

  if (existing?.status === "verified") {
    return NextResponse.json({ error: "Your KYC is already verified.", status: "verified" }, { status: 409 });
  }

  // Re-check guard: don't spend another MZ lookup on the identical number
  // within 10 minutes (covers spamming the button / fee burn).
  const checkedAt = existing?.provider_checked_at ? new Date(existing.provider_checked_at).getTime() : 0;
  const sameNumber = existing?.id_type === idType && existing?.id_number === idNumber;
  if (sameNumber && checkedAt && Date.now() - checkedAt < RECHECK_GUARD_MS) {
    if (existing?.provider_status === "not_found") {
      return NextResponse.json(
        { error: `MZ found no record for this ${typeLabel}. Check the number and try again.`, status: "rejected" },
        { status: 422 }
      );
    }
    if (existing?.status === "pending") {
      return NextResponse.json(
        { status: "pending", mode: "manual", message: "Your KYC is submitted and awaiting review. We'll update your status once it's reviewed." },
        { status: 200 }
      );
    }
  }

  // Run the MZ check (server-side only — the key never reaches the browser).
  let outcome: MzIdentityOutcome;
  if (!mzConfig().live) {
    outcome = { outcome: "unavailable", message: "MZ Telecoms is not configured on the server", raw: null };
  } else {
    try {
      outcome = idType === "nin" ? await mzVerifyNin(idNumber) : await mzVerifyBvn(idNumber);
    } catch (e: any) {
      outcome = { outcome: "unavailable", message: e?.message || "MZ verification failed", raw: null };
    }
  }
  console.log(`[kyc] ${typeLabel} •••${idNumber.slice(-4)} -> ${outcome.outcome}`);

  const base = {
    user_id: user.id,
    legal_name: legalName,
    dob,
    id_type: idType,
    id_number: idNumber,
    id_last4: idNumber.slice(-4),
    provider: "mz",
    provider_checked_at: nowIso,
    updated_at: nowIso,
  };

  async function save(fields: Record<string, any>) {
    const { error } = await admin!.from("kyc_verifications").upsert(fields, { onConflict: "user_id" });
    return error;
  }

  if (outcome.outcome === "found" && outcome.record) {
    const nameOk = mzNamesMatch(legalName, outcome.record);
    const dobOk = dobMatch(dob, outcome.record.dob);
    const providerStatus = nameOk && dobOk !== false ? "matched" : "mismatch";
    const dbError = await save({
      ...base,
      status: providerStatus === "matched" ? "verified" : "pending",
      provider_status: providerStatus,
      provider_response: { ...outcome.record, message: outcome.message },
      review_note:
        providerStatus === "matched"
          ? `Auto-verified via MZ Telecoms ${typeLabel} check`
          : `MZ ${typeLabel} record found but details differ from the submission — manual review`,
      reviewed_at: providerStatus === "matched" ? nowIso : null,
    });
    if (dbError) return NextResponse.json({ error: dbError.message }, { status: 500 });
    if (providerStatus === "matched") {
      return NextResponse.json({
        status: "verified",
        message: "Your identity was verified automatically. Your KYC status is now Verified.",
      });
    }
    return NextResponse.json({
      status: "pending",
      mode: "manual",
      message: "We couldn't automatically verify some of your details, so your KYC was sent for manual review. We'll update your status once it's reviewed.",
    });
  }

  if (outcome.outcome === "not_found") {
    const dbError = await save({
      ...base,
      status: "rejected",
      provider_status: "not_found",
      provider_response: { message: outcome.message },
      review_note: `MZ found no record for this ${typeLabel} — check the number and resubmit`,
      reviewed_at: null,
    });
    if (dbError) return NextResponse.json({ error: dbError.message }, { status: 500 });
    return NextResponse.json(
      { error: `MZ found no record for this ${typeLabel}. Check the number and try again.`, status: "rejected" },
      { status: 422 }
    );
  }

  // Unavailable (MZ 500s today, timeouts, unconfigured): manual review path.
  const dbError = await save({
    ...base,
    status: "pending",
    provider_status: "unavailable",
    provider_response: { message: outcome.message },
    review_note: "Automatic MZ verification unavailable — awaiting manual review",
    reviewed_at: null,
  });
  if (dbError) return NextResponse.json({ error: dbError.message }, { status: 500 });
  return NextResponse.json({
    status: "pending",
    mode: "manual",
    message: "Automatic verification is unavailable right now, so your KYC was submitted for manual review. We'll update your status once it's reviewed.",
  });
}
