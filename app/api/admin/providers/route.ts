// GET  /api/admin/providers — MZ / Paystack / VTpass / Interswitch live state + topup queue
// POST /api/admin/providers {action:"process_topups"} — run MZ replenishment now
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { vtpassConfig } from "@/lib/vtpass";
import { pricingSummary } from "@/lib/pricing";
import { mzConfig, mzBalance, mzIsLowBalance, mzLowBalanceThreshold } from "@/lib/mztelecoms";
import { mzAutoTopupEnabled, mzTopupMinNgn, processMzTopups } from "@/lib/mz-topup";
import { paystackLive, paystackBalance } from "@/lib/paystack";
import { interswitchConfig } from "@/lib/interswitch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const [{ data: queue }, mzBal, mzLow, psBalance] = await Promise.all([
    admin.from("mz_topups").select("*").order("created_at", { ascending: false }).limit(20),
    mzBalance().catch(() => null),
    mzIsLowBalance().catch(() => false),
    paystackLive() ? paystackBalance().catch(() => null) : Promise.resolve(null),
  ]);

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
    slipPrices: summary.slipPrices,
    topupQueue: queue || [],
  });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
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
