// GET /api/admin/tickets?status= — support ticket inbox with user emails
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

  const status = new URL(req.url).searchParams.get("status") || "";
  let query = admin.from("support_tickets").select("*").order("updated_at", { ascending: false }).limit(50);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data || [];
  const userIds = [...new Set(rows.map((t) => t.user_id))];
  const emailById = new Map<string, string>();
  if (userIds.length) {
    const { data: profs } = await admin.from("profiles").select("id,email,full_name").in("id", userIds);
    for (const p of profs || []) emailById.set(p.id, p.email || "");
  }
  return NextResponse.json({
    tickets: rows.map((t) => ({ ...t, email: emailById.get(t.user_id) || "" })),
  });
}
