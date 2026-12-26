// GET /api/admin/kyc?status=pending — KYC review queue
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const status = new URL(req.url).searchParams.get("status") || "pending";
  const { data, error } = await admin
    .from("kyc_verifications")
    .select("*")
    .eq("status", status)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data || [];
  const userIds = rows.map((r) => r.user_id);
  const emailById = new Map<string, string>();
  if (userIds.length) {
    const { data: profs } = await admin.from("profiles").select("id,email,full_name").in("id", userIds);
    for (const p of profs || []) emailById.set(p.id, p.email || "");
  }
  return NextResponse.json({
    applications: rows.map((r) => ({ ...r, email: emailById.get(r.user_id) || "" })),
  });
}
