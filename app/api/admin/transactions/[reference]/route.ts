// POST /api/admin/transactions/[reference] {action:"recheck"|"refund"}
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { vtpassRequery } from "@/lib/vtpass";
import { completeTransaction, failAndRefund } from "@/lib/wallet-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ reference: string }> }) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { reference } = await ctx.params;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const action = String(body.action || "");

  const { data: tx } = await admin
    .from("wallet_transactions")
    .select("reference,status,kind,amount")
    .eq("reference", reference)
    .maybeSingle();
  if (!tx) return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
  if (tx.status !== "pending")
    return NextResponse.json({ error: `Transaction is ${tx.status} — only pending transactions can be rechecked/refunded` }, { status: 422 });

  if (action === "refund") {
    await failAndRefund({
      reference,
      description: `Admin refund — ${tx.kind} of ₦${Number(tx.amount).toLocaleString()} refunded`,
      providerStatus: "admin_refunded",
      providerResponse: { by: auth.user.email, at: new Date().toISOString() },
    });
    return NextResponse.json({ ok: true, outcome: "refunded" });
  }

  if (action === "recheck") {
    try {
      const r = await vtpassRequery(reference);
      if (r.status === "completed") {
        await completeTransaction({ reference, status: "completed", description: "Admin recheck — delivered", providerStatus: "delivered", providerResponse: r.raw });
        return NextResponse.json({ ok: true, outcome: "completed" });
      }
      if (r.status === "failed") {
        await failAndRefund({ reference, description: "Admin recheck — failed, refunded", providerStatus: "failed", providerResponse: r.raw });
        return NextResponse.json({ ok: true, outcome: "refunded" });
      }
      return NextResponse.json({ ok: true, outcome: "still_pending" });
    } catch (e: any) {
      return NextResponse.json({ error: `VTpass requery failed: ${e?.message || e}` }, { status: 502 });
    }
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
