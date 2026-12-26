// GET /api/admin/overview — dashboard aggregates + provider health.
import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { vtpassConfig } from "@/lib/vtpass";
import { effectiveMarkupPercent } from "@/lib/pricing";
import { mzConfig, mzBalance, mzIsLowBalance, mzLowBalanceThreshold } from "@/lib/mztelecoms";
import { mzAutoTopupEnabled, mzTopupMinNgn } from "@/lib/mz-topup";
import { paystackLive, paystackBalance } from "@/lib/paystack";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const dayIso = dayStart.toISOString();
  const stuckCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const emailFailCutoff = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

  // Dashboard range aggregates (today / last 7 / last 30 days) + previous-period deltas.
  const daysParam = Number(req.nextUrl.searchParams.get("days") || 7);
  const rangeDays = [1, 7, 30].includes(daysParam) ? daysParam : 7;
  const periodStartDate = new Date(dayStart);
  periodStartDate.setDate(periodStartDate.getDate() - (rangeDays - 1));
  const periodStart = periodStartDate.toISOString();
  const prevStartDate = new Date(periodStartDate);
  prevStartDate.setDate(prevStartDate.getDate() - rangeDays);
  const prevStart = prevStartDate.toISOString();

  const countTx = async (apply: (q: any) => any) => {
    const { count } = await apply(
      admin.from("wallet_transactions").select("*", { count: "exact", head: true })
    );
    return count || 0;
  };

  const [
    walletsRes,
    todayTxCount,
    todayCompleted,
    todayFailed,
    stuckPending,
    pendTopups,
    recentRes,
    mzBal,
    mzLow,
    psBalance,
    emailFailRes,
  ] = await Promise.all([
    admin.from("wallets").select("balance"),
    countTx((q) => q.gte("created_at", dayIso)),
    countTx((q) => q.eq("status", "completed").gte("created_at", dayIso)),
    countTx((q) => q.eq("status", "failed").gte("created_at", dayIso)),
    countTx((q) => q.eq("status", "pending").lt("created_at", stuckCutoff)),
    admin.from("mz_topups").select("amount_naira").eq("status", "pending"),
    admin
      .from("wallet_transactions")
      .select("id,reference,user_id,kind,category,amount,status,description,created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    mzBalance().catch(() => null),
    mzIsLowBalance().catch(() => false),
    paystackLive() ? paystackBalance().catch(() => null) : Promise.resolve(null),
    admin
      .from("deposit_email_log")
      .select("id", { count: "exact", head: true })
      .eq("status", "failed")
      .gte("created_at", emailFailCutoff),
  ]);

  const [
    { count: kycPending },
    { count: ticketsOpen },
    { data: todayRefundRows },
  ] = await Promise.all([
    admin.from("kyc_verifications").select("*", { count: "exact", head: true }).eq("status", "pending"),
    admin.from("support_tickets").select("*", { count: "exact", head: true }).eq("status", "open"),
    admin.from("wallet_transactions").select("amount").eq("kind", "refund").eq("status", "completed").gte("created_at", dayIso).limit(2000),
  ]);

  const liabilities = r2((walletsRes.data || []).reduce((s, w) => s + Number(w.balance || 0), 0));
  const pendingTopupAmount = r2((pendTopups.data || []).reduce((s, t) => s + Number(t.amount_naira || 0), 0));

  // today's money volume (completed purchases + deposits)
  const { data: todayRows } = await admin
    .from("wallet_transactions")
    .select("kind,amount")
    .eq("status", "completed")
    .gte("created_at", dayIso)
    .limit(2000);
  let purchaseVolume = 0;
  let depositVolume = 0;
  for (const row of todayRows || []) {
    if (row.kind === "purchase") purchaseVolume += Number(row.amount || 0);
    else depositVolume += Number(row.amount || 0);
  }

  // attach emails to recent transactions
  const recent = recentRes.data || [];
  const userIds = [...new Set(recent.map((t) => t.user_id))];
  const emailById = new Map<string, string>();
  if (userIds.length) {
    const { data: profs } = await admin.from("profiles").select("id,email").in("id", userIds);
    for (const p of profs || []) emailById.set(p.id, p.email || "");
  }

  // ---- range aggregates for the redesigned dashboard -------------------------
  const [{ data: periodRows }, { data: prevRows }, { data: profDates }] = await Promise.all([
    admin.from("wallet_transactions").select("kind,category,amount,status,created_at").gte("created_at", periodStart).order("created_at", { ascending: true }).limit(20000),
    admin.from("wallet_transactions").select("kind,amount,status").gte("created_at", prevStart).lt("created_at", periodStart).limit(20000),
    admin.from("profiles").select("created_at").limit(50000),
  ]);
  const isRevenue = (r: any) => r.status === "completed" && (r.kind === "purchase" || r.kind === "payme_out");
  const sumRev = (rows: any[]) => r2(rows.filter(isRevenue).reduce((s, r) => s + Math.abs(Number(r.amount || 0)), 0));
  const rateOf = (rows: any[]) => {
    const c = rows.filter((r) => r.status === "completed").length;
    const f = rows.filter((r) => r.status === "failed").length;
    return c + f > 0 ? Math.round((c / (c + f)) * 1000) / 10 : null;
  };
  const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const dailyMap = new Map<string, { revenueNgn: number; txCount: number; completed: number; failed: number }>();
  for (let i = 0; i < rangeDays; i++) {
    const d = new Date(periodStartDate);
    d.setDate(d.getDate() + i);
    dailyMap.set(dayKey(d), { revenueNgn: 0, txCount: 0, completed: 0, failed: 0 });
  }
  for (const r of periodRows || []) {
    const b = dailyMap.get(dayKey(new Date(r.created_at)));
    if (!b) continue;
    b.txCount++;
    if (r.status === "completed") b.completed++;
    if (r.status === "failed") b.failed++;
    if (isRevenue(r)) b.revenueNgn += Math.abs(Number(r.amount || 0));
  }
  const daily = [...dailyMap.entries()].map(([k, b]) => ({
    date: k,
    label: new Date(k + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    revenueNgn: r2(b.revenueNgn),
    txCount: b.txCount,
    successRate: b.completed + b.failed > 0 ? Math.round((b.completed / (b.completed + b.failed)) * 1000) / 10 : null,
  }));
  const svcKey = (r: any) => {
    const c = String(r.category || "");
    if (c === "airtime") return "airtime";
    if (c === "data") return "data";
    if (c === "cable") return "tv";
    if (c === "electricity") return "electricity";
    return "others";
  };
  const services = [
    { key: "airtime", label: "Airtime" },
    { key: "data", label: "Data" },
    { key: "tv", label: "TV" },
    { key: "electricity", label: "Electricity" },
    { key: "others", label: "Others" },
  ].map((d) => {
    const rows = (periodRows || []).filter((r) => svcKey(r) === d.key);
    return { ...d, successRate: rateOf(rows), total: rows.length };
  });
  const totals = {
    valueNgn: sumRev(periodRows || []),
    txCount: (periodRows || []).length,
    successRate: rateOf(periodRows || []),
    userCount: (profDates || []).length,
  };
  const pctChange = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);
  const prevRate = rateOf(prevRows || []);
  const prevUsers = (profDates || []).filter((p) => new Date(p.created_at) < periodStartDate).length;
  const deltas = {
    valuePct: pctChange(totals.valueNgn, sumRev(prevRows || [])),
    txPct: pctChange(totals.txCount, (prevRows || []).length),
    successPct: totals.successRate != null && prevRate != null ? Math.round((totals.successRate - prevRate) * 10) / 10 : null,
    usersPct: pctChange(totals.userCount, prevUsers),
  };

  return NextResponse.json({
    rangeDays,
    totals,
    deltas,
    daily,
    services,
    userDates: (profDates || []).map((p) => p.created_at),
    stats: {
      walletLiabilitiesNgn: liabilities,
      userCount: (walletsRes.data || []).length,
      txToday: todayTxCount,
      completedToday: todayCompleted,
      failedToday: todayFailed,
      purchaseVolumeTodayNgn: r2(purchaseVolume),
      depositVolumeTodayNgn: r2(depositVolume),
      refundVolumeTodayNgn: r2((todayRefundRows || []).reduce((s, t) => s + Number(t.amount || 0), 0)),
      kycPending: kycPending || 0,
      ticketsOpen: ticketsOpen || 0,
      stuckPending: stuckPending,
      mzTopupPendingCount: (pendTopups.data || []).length,
      mzTopupPendingAmountNgn: pendingTopupAmount,
      emailReceiptsFailed24h: emailFailRes.count || 0,
    },
    providers: {
      vtpassLive: vtpassConfig().live,
      mzConfigured: mzConfig().live,
      mzBalanceNgn: mzBal,
      mzLowBalance: mzLow,
      mzLowBalanceThresholdNgn: mzLowBalanceThreshold(),
      mzAutoTopup: mzAutoTopupEnabled(),
      mzTopupMinNgn: mzTopupMinNgn(),
      paystackLive: paystackLive(),
      paystackBalanceNgn: psBalance,
      markupPercent: await effectiveMarkupPercent(),
    },
    recent: recent.map((t) => ({ ...t, email: emailById.get(t.user_id) || "" })),
  });
}
