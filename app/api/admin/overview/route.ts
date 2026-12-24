// GET /api/admin/overview — dashboard aggregates + provider health.
import { NextResponse } from "next/server";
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

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const dayIso = dayStart.toISOString();
  const stuckCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const emailFailCutoff = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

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
      .select("reference,user_id,kind,category,amount,status,description,created_at")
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

  return NextResponse.json({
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
