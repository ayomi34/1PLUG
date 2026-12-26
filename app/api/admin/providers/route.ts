// GET  /api/admin/providers — MZ / Paystack / VTpass / Interswitch live state + topup queue
// POST /api/admin/providers {action:"process_topups"} — run MZ replenishment now
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { vtpassConfig } from "@/lib/vtpass";
import { pricingSummary } from "@/lib/pricing";
import { mzConfig, mzBalance, mzIsLowBalance, mzLowBalanceThreshold } from "@/lib/mztelecoms";
import { mzAutoTopupEnabled, mzTopupMinNgn, processMzTopups } from "@/lib/mz-topup";
import { smeplugConfig, smeplugBalance, smeplugIsLowBalance, smeplugLowBalanceThreshold } from "@/lib/smeplug";
import { paystackLive, paystackBalance } from "@/lib/paystack";
import { interswitchConfig } from "@/lib/interswitch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const smeLive = smeplugConfig().live;
  const [{ data: queue }, mzBal, mzLow, psBalance, smeBal, smeLow] = await Promise.all([
    admin.from("mz_topups").select("*").order("created_at", { ascending: false }).limit(20),
    mzBalance().catch(() => null),
    mzIsLowBalance().catch(() => false),
    paystackLive() ? paystackBalance().catch(() => null) : Promise.resolve(null),
    smeLive ? smeplugBalance().catch(() => null) : Promise.resolve(null),
    smeLive ? smeplugIsLowBalance().catch(() => false) : Promise.resolve(false),
  ]);

  // Real purchase success rates (30d) per vending supplier + daily series
  // for the performance chart. Purchases only; category maps to the supplier
  // that actually vends it (airtime/data -> SMEPlug, rest -> MZ).
  const cutoff30 = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
  const { data: purchases } = await admin
    .from("wallet_transactions")
    .select("category,status,created_at")
    .eq("kind", "purchase")
    .gte("created_at", cutoff30)
    .order("created_at", { ascending: true })
    .limit(20000);
  const supplierOf = (cat: string) =>
    cat === "airtime" || cat === "data" ? "smeplug" : ["cable", "electricity", "exam", "nin-slip"].includes(cat) ? "mz" : null;
  const rateOf = (done: number, fail: number) => (done + fail > 0 ? Math.round((done / (done + fail)) * 1000) / 10 : null);
  const agg: Record<string, { done: number; fail: number }> = { smeplug: { done: 0, fail: 0 }, mz: { done: 0, fail: 0 }, all: { done: 0, fail: 0 } };
  const dayAgg = new Map<string, { done: number; fail: number }>();
  for (const tx of purchases || []) {
    const sup = supplierOf(String(tx.category || ""));
    if (!sup) continue;
    const day = String(tx.created_at).slice(0, 10);
    const bucket = dayAgg.get(day) || { done: 0, fail: 0 };
    if (tx.status === "completed") { agg[sup].done++; agg.all.done++; bucket.done++; }
    if (tx.status === "failed") { agg[sup].fail++; agg.all.fail++; bucket.fail++; }
    dayAgg.set(day, bucket);
  }
  const performance = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.now() - (29 - i) * 86400 * 1000);
    const key = d.toISOString().slice(0, 10);
    const b = dayAgg.get(key) || { done: 0, fail: 0 };
    return { date: key, rate: rateOf(b.done, b.fail) };
  });

  const summary = await pricingSummary();
  const isw = interswitchConfig();
  return NextResponse.json({
    providers: {
      vtpassLive: vtpassConfig().live,
      mzConfigured: mzConfig().live,
      mzBalanceNgn: mzBal,
      mzLowBalance: mzLow,
      mzLowBalanceThresholdNgn: mzLowBalanceThreshold(),
      mzAutoTopup: mzAutoTopupEnabled(),
      mzTopupMinNgn: mzTopupMinNgn(),
      smeConfigured: smeLive,
      smeBalanceNgn: smeBal,
      smeLowBalance: smeLow,
      smeLowBalanceThresholdNgn: smeLive ? smeplugLowBalanceThreshold() : 0,
      paystackLive: paystackLive(),
      paystackBalanceNgn: psBalance,
      markupPercent: summary.markupPercent,
      interswitch: {
        configured: isw.configured,
        env: isw.env,
        baseUrl: isw.baseUrl,
        terminalId: isw.terminalId || null,
        referencePrefix: isw.referencePrefix || null,
      },
    },
    success30: {
      overall: rateOf(agg.all.done, agg.all.fail),
      smeplug: rateOf(agg.smeplug.done, agg.smeplug.fail),
      mz: rateOf(agg.mz.done, agg.mz.fail),
    },
    performance,
    slipPrices: summary.slipPrices,
    topupQueue: queue || [],
  });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (String(body.action || "") !== "process_topups")
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const run = await processMzTopups().catch((e) => ({ error: String(e?.message || e) } as any));
  return NextResponse.json({ ok: true, run, by: auth.user.email });
}
