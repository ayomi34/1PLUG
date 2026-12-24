// GET /api/health — public configuration flags (no secrets) so the UI can
// show honestly whether each live service is configured, and you can verify
// your deployment env.
import { NextResponse } from "next/server";
import { vtpassConfig } from "@/lib/vtpass";
import { effectiveMarkupPercent } from "@/lib/pricing";
import { paystackLive } from "@/lib/paystack";
import { supabaseConfigured, supabaseAdmin, getUserFromRequest } from "@/lib/supabase";
import { mzConfig, mzIsLowBalance, mzLowBalanceThreshold } from "@/lib/mztelecoms";
import { mzAutoTopupEnabled } from "@/lib/mz-topup";
import { smeplugConfig, smeplugIsLowBalance, smeplugLowBalanceThreshold } from "@/lib/smeplug";
import { palmpayConfigured, palmpayWebhookConfigured } from "@/lib/palmpay";
import { SITE_NAME } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const vt = vtpassConfig();
  // Detailed configuration (provider flags, float alerts, markup) is for
  // signed-in callers only — anonymous probes get a minimal liveness reply
  // so this endpoint can't be used for reconnaissance.
  let authed = false;
  try {
    authed = !!(await getUserFromRequest(req));
  } catch {
    authed = false;
  }
  if (!authed) {
    return NextResponse.json({ site: SITE_NAME, healthy: true });
  }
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
