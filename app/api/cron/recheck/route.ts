// GET /api/cron/recheck — scheduled by vercel.json (every 10 minutes).
// Mirrors the source project's recheck_pending_vtu job: find purchases stuck
// in "pending" for >10 minutes, requery VTPass, then complete or refund.
// Protect it: set CRON_SECRET; Vercel Cron sends `Authorization: Bearer …`.
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { vtpassRequery, vtpassConfig } from "@/lib/vtpass";
import { supabaseAdmin } from "@/lib/supabase";
import { completeTransaction, failAndRefund } from "@/lib/wallet-server";
import { processMzTopups } from "@/lib/mz-topup";
import { smeplugConfig, smeRequery } from "@/lib/smeplug";
import { getPlatform } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  // Fail CLOSED: without a configured secret the endpoint stays shut, and
  // the comparison is constant-time so the secret can't be probed byte-wise.
  const secret = process.env.CRON_SECRET || "";
  const provided = req.headers.get("authorization") || "";
  const expected = `Bearer ${secret}`;
  const authorized =
    secret.length > 0 &&
    provided.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
  if (!authorized) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ skipped: "supabase_not_configured" });
  // MZ auto top-up runs independently of VTpass rechecks.
  const mzTopup = await processMzTopups().catch((e) => {
    console.error("[cron] mz topup failed:", e);
    return undefined;
  });
  const platform = await getPlatform();
  if (!platform.autoRecheck) return NextResponse.json({ ok: true, mzTopup, skipped: "auto_recheck_off" });
  if (!vtpassConfig().live) return NextResponse.json({ ok: true, mzTopup, skipped: "vtpass_not_configured" });

  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: pending, error } = await admin
    .from("wallet_transactions")
    .select("reference")
    .eq("status", "pending")
    .eq("kind", "purchase")
    .lt("created_at", cutoff)
    .limit(50);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const stats = { checked: 0, completed: 0, failed: 0, still_pending: 0 };
  for (const tx of pending || []) {
    stats.checked++;
    try {
      // SMEPlug purchases settle by customer_reference (= our reference).
      // Only a definitive SMEPlug status wins; anything else falls through
      // to the VTpass requery below.
      let r: any = null;
      if (smeplugConfig().live) {
        const sr = await smeRequery(tx.reference);
        if (sr.status === "completed" || sr.status === "failed") r = { status: sr.status, raw: sr.raw };
      }
      if (!r) r = await vtpassRequery(tx.reference);
      if (r.status === "completed") {
        await completeTransaction({ reference: tx.reference, status: "completed", description: "Cron recheck — delivered", providerStatus: "delivered", providerResponse: r.raw });
        stats.completed++;
      } else if (r.status === "failed") {
        await failAndRefund({ reference: tx.reference, description: "Cron recheck — failed, refunded", providerStatus: "failed", providerResponse: r.raw });
        stats.failed++;
      } else {
        stats.still_pending++;
      }
    } catch {
      stats.still_pending++;
    }
  }
  return NextResponse.json({ ok: true, mzTopup, stats });
}
