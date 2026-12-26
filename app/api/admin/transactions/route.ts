// GET  /api/admin/transactions?status=&kind=&q=&page= — searchable tx list
// POST /api/admin/transactions {action:"recheck_all"} — requery stuck pendings
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { vtpassRequery } from "@/lib/vtpass";
import { completeTransaction, failAndRefund } from "@/lib/wallet-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";


export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const url = new URL(req.url);
  const status = url.searchParams.get("status") || "";
  const kind = url.searchParams.get("kind") || "";
  const category = url.searchParams.get("category") || "";
  const q = (url.searchParams.get("q") || "").trim();
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const daysParam = Number(url.searchParams.get("days") || 0);
  const rangeDays = [0, 1, 7, 30].includes(daysParam) ? daysParam : 0;
  const perPageParam = Number(url.searchParams.get("perPage") || 25);
  const perPage = [10, 25, 50, 100].includes(perPageParam) ? perPageParam : 25;
  const gateway = url.searchParams.get("gateway") || "";
  const startDate = new Date();
  startDate.setHours(0, 0, 0, 0);
  if (rangeDays > 0) startDate.setDate(startDate.getDate() - (rangeDays - 1));
  const rangeStart = rangeDays > 0 ? startDate.toISOString() : null;
  const prevStartDate = new Date(startDate);
  prevStartDate.setDate(prevStartDate.getDate() - rangeDays);

  let query = admin
    .from("wallet_transactions")
    .select("reference,user_id,kind,category,amount,status,description,recipient,service_id,provider_status,created_at", { count: "exact" })
    .order("created_at", { ascending: false });
  if (status) query = query.eq("status", status);
  if (kind) query = query.eq("kind", kind);
  if (category) query = query.eq("category", category);
  if (rangeStart) query = query.gte("created_at", rangeStart);
  // Gateway = the provider that actually processed the transaction (derived
  // from kind/category, matching current routing: SMEPlug airtime+data,
  // MZ cable/electricity/exam, Paystack deposits, internal wallet transfers).
  if (gateway === "paystack") query = query.eq("kind", "deposit").ilike("description", "%paystack%");
  else if (gateway === "palmpay") query = query.eq("kind", "deposit").ilike("description", "%palmpay%");
  else if (gateway === "smeplug") query = query.eq("kind", "purchase").in("category", ["airtime", "data"]);
  else if (gateway === "mz") query = query.eq("kind", "purchase").in("category", ["cable", "electricity", "exam", "nin-slip"]);
  else if (gateway === "wallet") query = query.in("kind", ["payme_in", "payme_out", "refund"]);
  if (q) {
    const { data: profs } = await admin.from("profiles").select("id").ilike("email", `%${q}%`).limit(50);
    const ids = (profs || []).map((p) => p.id);
    const safe = q.replace(/[%(),]/g, "");
    const parts = [`reference.ilike.%${safe}%`, `description.ilike.%${safe}%`, `recipient.ilike.%${safe}%`];
    if (ids.length) parts.push(`user_id.in.(${ids.join(",")})`);
    query = query.or(parts.join(","));
  }

  const { data, count, error } = await query.range((page - 1) * perPage, page * perPage - 1);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data || [];
  const userIds = [...new Set(rows.map((t) => t.user_id))];
  const emailById = new Map<string, string>();
  if (userIds.length) {
    const { data: profs } = await admin.from("profiles").select("id,email").in("id", userIds);
    for (const p of profs || []) emailById.set(p.id, p.email || "");
  }

  // Summary-card stats for the selected range (ignores list filters).
  const statStart = rangeStart || "1970-01-01T00:00:00.000Z";
  const [{ data: periodRows }, { data: prevRows }] = await Promise.all([
    admin.from("wallet_transactions").select("kind,amount,status").gte("created_at", statStart).limit(20000),
    rangeDays > 0
      ? admin.from("wallet_transactions").select("kind,amount,status").gte("created_at", prevStartDate.toISOString()).lt("created_at", statStart).limit(20000)
      : Promise.resolve({ data: [] as any[] }),
  ]);
  const isRevenue = (r: any) => r.status === "completed" && (r.kind === "purchase" || r.kind === "payme_out");
  const sumRev = (list: any[]) => Math.round(list.filter(isRevenue).reduce((s: number, r: any) => s + Math.abs(Number(r.amount || 0)), 0) * 100) / 100;
  const rateOf = (list: any[]) => {
    const c = list.filter((r) => r.status === "completed").length;
    const f = list.filter((r) => r.status === "failed").length;
    return c + f > 0 ? Math.round((c / (c + f)) * 1000) / 10 : null;
  };
  const pctChange = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);
  const pRows: any[] = periodRows || [];
  const pvRows: any[] = (prevRows as any[]) || [];
  const stats = {
    totalAmountNgn: sumRev(pRows),
    txCount: pRows.length,
    successRate: rateOf(pRows),
    pendingCount: pRows.filter((r) => r.status === "pending").length,
  };
  const prevRate = rateOf(pvRows);
  const deltas = {
    amountPct: pctChange(stats.totalAmountNgn, sumRev(pvRows)),
    txPct: rangeDays > 0 ? pctChange(stats.txCount, pvRows.length) : null,
    successPct: stats.successRate != null && prevRate != null ? Math.round((stats.successRate - prevRate) * 10) / 10 : null,
    pendingPct: rangeDays > 0 ? pctChange(stats.pendingCount, pvRows.filter((r) => r.status === "pending").length) : null,
  };

  return NextResponse.json({
    transactions: rows.map((t) => ({ ...t, email: emailById.get(t.user_id) || "" })),
    total: count || 0,
    page,
    perPage,
    rangeDays,
    stats,
    deltas,
  });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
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
