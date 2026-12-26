// POST /api/admin/tickets/[id] {reply?, status?} — respond / close a ticket
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = ["open", "responded", "closed"];

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { id } = await ctx.params;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const reply = String(body.reply || "").trim().slice(0, 2000);
  const statusRaw = String(body.status || "");
  if (statusRaw && !STATUSES.includes(statusRaw))
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  if (!reply && !statusRaw)
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (reply) {
    patch.admin_reply = reply;
    patch.status = statusRaw || "responded";
  } else {
    patch.status = statusRaw;
  }

  const { data, error } = await admin.from("support_tickets").update(patch).eq("id", id).select("*").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  return NextResponse.json({ ok: true, ticket: data });
}
