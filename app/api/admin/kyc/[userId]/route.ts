// POST /api/admin/kyc/[userId] {decision:"verified"|"rejected", note?}
// Also syncs public.profiles verification fields (standard badge on
// approval; premium/elite preserved) and writes an audit row.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { writeAudit } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ userId: string }> }) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { userId } = await ctx.params;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const decision = String(body.decision || "");
  if (decision !== "verified" && decision !== "rejected")
    return NextResponse.json({ error: "Decision must be verified or rejected" }, { status: 400 });
  const note = String(body.note || "").slice(0, 300) || null;

  const { data, error } = await admin
    .from("kyc_verifications")
    .update({ status: decision, review_note: note, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "KYC application not found" }, { status: 404 });

  // Sync the customer-facing verification fields on public.profiles.
  // Approval grants a Standard badge (an existing Premium/Elite level is
  // preserved — KYC never auto-upgrades or downgrades it). Rejection only
  // marks the profile rejected when no premium/elite level is held.
  try {
    const { data: prof } = await admin
      .from("profiles")
      .select("email,verification_level,verified_at,verified_by")
      .eq("id", userId)
      .maybeSingle();
    const now = new Date().toISOString();
    if (decision === "verified") {
      const keepLevel = prof?.verification_level === "premium" || prof?.verification_level === "elite"
        ? prof.verification_level
        : "standard";
      await admin.from("profiles").update({
        verification_status: "verified",
        verification_level: keepLevel,
        verified_at: prof?.verified_at || now,
        verified_by: prof?.verified_by || auth.user.id,
      }).eq("id", userId);
    } else if (prof?.verification_level !== "premium" && prof?.verification_level !== "elite") {
      await admin.from("profiles").update({ verification_status: "rejected" }).eq("id", userId);
    }
    await writeAudit(auth.email, auth.role, "kyc.decision", prof?.email || userId, {
      userId,
      decision,
      note: note || undefined,
      verificationLevelAfter: decision === "verified" ? (prof?.verification_level === "premium" || prof?.verification_level === "elite" ? prof.verification_level : "standard") : (prof?.verification_level || "none"),
    });
  } catch (e) {
    console.error("[kyc] profile verification sync failed:", e);
  }

  return NextResponse.json({ ok: true, application: data });
}
