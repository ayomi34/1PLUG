// POST /api/vtpass/requery { request_id }
// Rechecks a pending purchase with VTPass and syncs the wallet ledger
// (complete on delivered, refund on failed) — the rollback-safe pattern
// from the source project's recheck_pending_vtu job.
import { NextResponse } from "next/server";
import { vtpassRequery } from "@/lib/vtpass";
import { getUserFromRequest, completeTransaction, failAndRefund } from "@/lib/wallet-server";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const requestId = String(body.request_id || "");
  if (!requestId) return NextResponse.json({ error: "request_id is required" }, { status: 400 });

  let r: { status: "completed" | "pending" | "failed"; raw: any };
  try {
    r = await vtpassRequery(requestId);
  } catch (e) {
    return NextResponse.json({ error: "Requery failed: " + String(e) }, { status: 502 });
  }

  const user = await getUserFromRequest(req);
  if (user && supabaseAdmin() && r.status !== "pending") {
    if (r.status === "completed") {
      await completeTransaction({
        reference: requestId,
        status: "completed",
        description: "Requery — delivered",
        providerStatus: "delivered",
        providerResponse: r.raw,
      });
    } else {
      await failAndRefund({
        reference: requestId,
        description: "Requery — failed, refunded",
        providerStatus: "failed",
        providerResponse: r.raw,
      });
    }
  }
  return NextResponse.json({ ok: true, request_id: requestId, status: r.status });
}
