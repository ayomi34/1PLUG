// GET /api/id-verify/my-slips — list the signed-in customer's completed
// NIN slip purchases (for the Reprint page). Re-downloads go through
// POST /api/id-verify/reprint, which re-verifies ownership.
import { NextResponse } from "next/server";
import { supabaseAdmin, getUserFromRequest } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "You must be logged in to view your slips." }, { status: 401 });
  }
  const admin = supabaseAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Slip history is unavailable right now." }, { status: 503 });
  }
  const { data, error } = await admin
    .from("wallet_transactions")
    .select("reference, amount, created_at, provider_response")
    .eq("user_id", user.id)
    .eq("category", "nin-slip")
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    return NextResponse.json({ error: "Could not load your slips right now." }, { status: 500 });
  }
  const slips = (data || []).map((tx: any) => {
    const pr: any = tx.provider_response || {};
    return {
      reference: tx.reference,
      amount: Number(tx.amount || 0),
      createdAt: tx.created_at,
      slipType: pr.slipType || null,
      slipLabel: pr.slipLabel || null,
      provider: pr.provider || null,
      hasPdf: !!pr.slipPath || !!pr.hasPdf,
      slipUrl: pr.slipUrl || null,
    };
  });
  return NextResponse.json({ ok: true, slips });
}
