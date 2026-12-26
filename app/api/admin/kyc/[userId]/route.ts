// POST /api/admin/kyc/[userId] {decision:"verified"|"rejected", note?}
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";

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
  return NextResponse.json({ ok: true, application: data });
}
