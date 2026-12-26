// GET /api/admin/reports?days=7|14|30 — daily volume series, status and
// category breakdowns, and top users for the Reports & Analytics section.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const rawDays = Number(new URL(req.url).searchParams.get("days") || 14);
  const days = [7, 14, 30].includes(rawDays) ? rawDays : 14;

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const startIso = start.toISOString();

  const { data, error } = await admin
    .from("wallet_transactions")
    .select("user_id,kind,category,amount,status,created_at")
    .gte("created_at", startIso)
    .limit(20000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = data || [];

  const dayKey = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const daily: Record<string, any> = {};
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    daily[k] = {
      date: k,
      purchaseVolumeNgn: 0,
      purchaseCount: 0,
      depositVolumeNgn: 0,
      depositCount: 0,
      refundVolumeNgn: 0,
      refundCount: 0,
    };
  }

  const byStatus: Record<string, { count: number; volumeNgn: number }> = {};
  const byCategory: Record<string, { count: number; volumeNgn: number }> = {};
  const byUser = new Map<string, { volumeNgn: number; count: number }>();
  const totals = { purchaseVolumeNgn: 0, purchaseCount: 0, depositVolumeNgn: 0, depositCount: 0, refundVolumeNgn: 0, refundCount: 0, txCount: rows.length };

  for (const r of rows) {
    const amt = Number(r.amount || 0);
    const k = dayKey(r.created_at);
    const bucket = daily[k] || (daily[k] = { date: k, purchaseVolumeNgn: 0, purchaseCount: 0, depositVolumeNgn: 0, depositCount: 0, refundVolumeNgn: 0, refundCount: 0 });

    if (r.kind === "purchase" && r.status === "completed") {
      bucket.purchaseVolumeNgn += amt; bucket.purchaseCount++;
      totals.purchaseVolumeNgn += amt; totals.purchaseCount++;
    } else if (r.kind === "deposit" && r.status === "completed") {
      bucket.depositVolumeNgn += amt; bucket.depositCount++;
      totals.depositVolumeNgn += amt; totals.depositCount++;
    } else if (r.kind === "refund") {
      bucket.refundVolumeNgn += amt; bucket.refundCount++;
      totals.refundVolumeNgn += amt; totals.refundCount++;
    }

    const st = byStatus[r.status] || (byStatus[r.status] = { count: 0, volumeNgn: 0 });
    st.count++; st.volumeNgn += amt;

    if (r.kind === "purchase") {
      const cat = r.category || "unclassified";
      const c = byCategory[cat] || (byCategory[cat] = { count: 0, volumeNgn: 0 });
      c.count++; c.volumeNgn += amt;
    }

    const u = byUser.get(r.user_id) || { volumeNgn: 0, count: 0 };
    u.volumeNgn += amt; u.count++;
    byUser.set(r.user_id, u);
  }

  const topUsersRaw = [...byUser.entries()]
    .sort((a, b) => b[1].volumeNgn - a[1].volumeNgn)
    .slice(0, 8);
  const emailById = new Map<string, string>();
  if (topUsersRaw.length) {
    const { data: profs } = await admin.from("profiles").select("id,email,full_name").in("id", topUsersRaw.map(([id]) => id));
    for (const p of profs || []) emailById.set(p.id, p.email || "");
  }

  return NextResponse.json({
    days,
    daily: Object.values(daily).map((d) => ({
      ...d,
      purchaseVolumeNgn: r2(d.purchaseVolumeNgn),
      depositVolumeNgn: r2(d.depositVolumeNgn),
      refundVolumeNgn: r2(d.refundVolumeNgn),
    })),
    byStatus: Object.entries(byStatus).map(([status, v]) => ({ status, count: v.count, volumeNgn: r2(v.volumeNgn) })),
    byCategory: Object.entries(byCategory)
      .map(([category, v]) => ({ category, count: v.count, volumeNgn: r2(v.volumeNgn) }))
      .sort((a, b) => b.volumeNgn - a.volumeNgn),
    totals: {
      ...totals,
      purchaseVolumeNgn: r2(totals.purchaseVolumeNgn),
      depositVolumeNgn: r2(totals.depositVolumeNgn),
      refundVolumeNgn: r2(totals.refundVolumeNgn),
    },
    topUsers: topUsersRaw.map(([id, v]) => ({ userId: id, email: emailById.get(id) || "", volumeNgn: r2(v.volumeNgn), count: v.count })),
  });
}
