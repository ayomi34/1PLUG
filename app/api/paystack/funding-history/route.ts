// GET /api/paystack/funding-history — the signed-in customer's Paystack
// wallet-funding history (dedicated-account deposits recorded by the
// webhook in payment_transactions). Optional ?reference= returns one
// deposit in detail. Other customers' records are never visible here.
import { NextResponse } from "next/server";
import { supabaseAdmin, getUserFromRequest } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function shape(row: any) {
  return {
    id: row.id,
    reference: row.external_reference,
    amount: Number(row.amount || 0),
    currency: row.currency || "NGN",
    provider: row.provider,
    method: row.payment_channel === "dedicated_nuban" ? "Bank transfer (dedicated account)" : "Paystack payment",
    channel: row.payment_channel || null,
    status: row.status === "completed" ? "successful" : row.status === "failed" ? "failed" : "pending",
    failureReason: row.failure_reason || null,
    paidAt: row.paid_at || null,
    createdAt: row.created_at,
  };
}

export async function GET(req: Request) {
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Accounts are not configured on the server yet." }, { status: 503 });
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const url = new URL(req.url);
  const reference = (url.searchParams.get("reference") || "").trim();

  let q = admin
    .from("payment_transactions")
    .select("*")
    .eq("user_id", user.id)
    .eq("provider", "paystack")
    .order("created_at", { ascending: false });
  if (reference) q = q.eq("external_reference", reference).limit(1);
  else q = q.limit(50);

  const { data, error } = await q;
  if (error) return NextResponse.json({ error: "Could not load funding history." }, { status: 500 });
  const rows = (data || []).map(shape);
  return NextResponse.json({ transactions: rows, transaction: reference ? rows[0] || null : undefined });
}
