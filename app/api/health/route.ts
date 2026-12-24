// GET /api/health — public configuration flags (no secrets) so the UI can
// show honestly whether each live service is configured, and you can verify
// your deployment env.
import { NextResponse } from "next/server";
import { vtpassConfig } from "@/lib/vtpass";
import { effectiveMarkupPercent } from "@/lib/pricing";
import { paystackLive } from "@/lib/paystack";
import { supabaseConfigured, supabaseAdmin } from "@/lib/supabase";
import { mzConfig, mzIsLowBalance, mzLowBalanceThreshold } from "@/lib/mztelecoms";
import { mzAutoTopupEnabled } from "@/lib/mz-topup";
import { smeplugConfig, smeplugIsLowBalance, smeplugLowBalanceThreshold } from "@/lib/smeplug";
import { palmpayConfigured, palmpayWebhookConfigured } from "@/lib/palmpay";
import { SITE_NAME } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const vt = vtpassConfig();
  return NextResponse.json({
    site: SITE_NAME,
    vtpassLive: vt.live,
    mzConfigured: mzConfig().live,
    mzLowBalance: await mzIsLowBalance().catch(() => false),
    mzLowBalanceThresholdNgn: mzLowBalanceThreshold(),
    mzAutoTopup: mzAutoTopupEnabled(),
    smeplugConfigured: smeplugConfig().live,
    smeplugLowBalance: await smeplugIsLowBalance().catch(() => false),
    smeplugLowBalanceThresholdNgn: smeplugLowBalanceThreshold(),
    paystackLive: paystackLive(),
    palmpayConfigured: palmpayConfigured(),
    palmpayWebhookConfigured: palmpayWebhookConfigured(),
    supabaseConfigured: supabaseConfigured(),
    supabaseAdminConfigured: !!supabaseAdmin(),
    markupPercent: await effectiveMarkupPercent(),
    healthy: true,
  });
}
