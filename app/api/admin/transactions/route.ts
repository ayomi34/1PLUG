// GET  /api/admin/transactions?status=&kind=&q=&page= — searchable tx list
// POST /api/admin/transactions {action:"recheck_all"} — requery stuck pendings
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { vtpassRequery } from "@/lib/vtpass";
import { completeTransaction, failAndRefund } from "@/lib/wallet-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PER_PAGE = 25;

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const url = new URL(req.url);
  const status = url.searchParams.get("status") || "";
  const kind = url.searchParams.get("kind") || "";
  const category = url.searchParams.get("category") || "";
  const q = (url.searchParams.get("q") || "").trim();
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);

  let query = admin
    .from("wallet_transactions")
    .select("reference,user_id,kind,category,amount,status,description,recipient,service_id,provider_status,created_at", { count: "exact" })
    .order("created_at", { ascending: false });
  if (status) query = query.eq("status", status);
  if (kind) query = query.eq("kind", kind);
  if (category) query = query.eq("category", category);
  if (q) {
    const { data: profs } = await admin.from("profiles").select("id").ilike("email", `%${q}%`).limit(50);
    const ids = (profs || []).map((p) => p.id);
    const safe = q.replace(/[%(),]/g, "");
    const parts = [`reference.ilike.%${safe}%`, `description.ilike.%${safe}%`, `recipient.ilike.%${safe}%`];
    if (ids.length) parts.push(`user_id.in.(${ids.join(",")})`);
    query = query.or(parts.join(","));
  }

  const { data, count, error } = await query.range((page - 1) * PER_PAGE, page * PER_PAGE - 1);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data || [];
  const userIds = [...new Set(rows.map((t) => t.user_id))];
  const emailById = new Map<string, string>();
  if (userIds.length) {
    const { data: profs } = await admin.from("profiles").select("id,email").in("id", userIds);
    for (const p of profs || []) emailById.set(p.id, p.email || "");
  }

  return NextResponse.json({
    transactions: rows.map((t) => ({ ...t, email: emailById.get(t.user_id) || "" })),
    total: count || 0,
    page,
    perPage: PER_PAGE,
  });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (String(body.action || "") !== "recheck_all")
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });

  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: pending } = await admin
    .from("wallet_transactions")
    .select("reference")
    .eq("status", "pending")
    .eq("kind", "purchase")
    .lt("created_at", cutoff)
    .limit(20);

  const stats = { checked: 0, completed: 0, failed: 0, still_pending: 0 };
  for (const tx of pending || []) {
    stats.checked++;
    try {
      const r = await vtpassRequery(tx.reference);
      if (r.status === "completed") {
        await completeTransaction({ reference: tx.reference, status: "completed", description: "Admin recheck — delivered", providerStatus: "delivered", providerResponse: r.raw });
        stats.completed++;
      } else if (r.status === "failed") {
        await failAndRefund({ reference: tx.reference, description: "Admin recheck — failed, refunded", providerStatus: "failed", providerResponse: r.raw });
        stats.failed++;
      } else {
        stats.still_pending++;
      }
    } catch {
      stats.still_pending++;
    }
  }
  return NextResponse.json({ ok: true, stats, by: auth.user.email });
}
