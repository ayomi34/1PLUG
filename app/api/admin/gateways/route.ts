// GET /api/admin/gateways — money-in rails: Paystack (card/transfer funding)
// and PalmPay dedicated virtual accounts. Balances are live where the
// provider exposes them; PalmPay collections settle to the merchant account,
// so we report our configured state, account counts and credited deposits.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { paystackLive, paystackBalance } from "@/lib/paystack";
import { palmpayConfigured, palmpayWebhookConfigured, palmpayBaseUrl } from "@/lib/palmpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const [psBalance, vaRes, creditsRes] = await Promise.all([
    paystackLive() ? paystackBalance().catch(() => null) : Promise.resolve(null),
    admin
      .from("palmpay_virtual_accounts")
      .select("user_id,virtual_account_no,virtual_account_name,status,created_at")
      .order("created_at", { ascending: false })
      .limit(10),
    admin
      .from("wallet_transactions")
      .select("amount")
      .eq("kind", "deposit")
      .ilike("reference", "PLUG-PALMPAY-%")
      .limit(5000),
  ]);

  const accounts = vaRes.data || [];
  const byStatus: Record<string, number> = {};
  for (const a of accounts) byStatus[a.status] = (byStatus[a.status] || 0) + 1;
  // Exact total via a head-count query (the list above is only the latest 10).
  const { count: vaTotal } = await admin
    .from("palmpay_virtual_accounts")
    .select("*", { count: "exact", head: true });

  const emailById = new Map<string, string>();
  if (accounts.length) {
    const { data: profs } = await admin.from("profiles").select("id,email").in("id", accounts.map((a) => a.user_id));
    for (const p of profs || []) emailById.set(p.id, p.email || "");
  }

  const credits = creditsRes.data || [];
  return NextResponse.json({
    paystack: {
      live: paystackLive(),
      balanceNgn: psBalance ? (psBalance["NGN"] ?? null) : null,
      balanceRaw: psBalance,
    },
    palmpay: {
      configured: palmpayConfigured(),
      webhookConfigured: palmpayWebhookConfigured(),
      env: palmpayBaseUrl().includes("sandbox") ? "sandbox" : "production",
      accountsTotal: vaTotal || 0,
      accountsRecentByStatus: byStatus,
      recentAccounts: accounts.map((a) => ({ ...a, email: emailById.get(a.user_id) || "" })),
      creditsCount: credits.length,
      creditsTotalNgn: r2(credits.reduce((s, c) => s + Number(c.amount || 0), 0)),
    },
  });
}
