// Public developer API — walletread endpoint.
// Authenticate with a key created under Profile → API & Integrations:
//   GET /api/v1/wallet
//   Header: x-api-key: nova_sk_…   (or Authorization: Bearer nova_sk_…)
// Only the SHA-256 hash of a key is stored server-side.
import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function apiKeyFromRequest(req: Request): string | null {
  const headerKey = req.headers.get("x-api-key");
  if (headerKey) return headerKey.trim();
  const auth = req.headers.get("authorization") || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  return null;
}

export async function GET(req: Request) {
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "API is not configured on the server yet." }, { status: 503 });

  const provided = apiKeyFromRequest(req);
  if (!provided || !provided.startsWith("nova_sk_")) {
    return NextResponse.json({ error: "Missing API key. Send x-api-key: nova_sk_… (create one in Profile → API & Integrations)." }, { status: 401 });
  }

  const { data: keyRow, error } = await admin
    .from("api_keys")
    .select("id, user_id, scopes, expires_at, revoked_at")
    .eq("key_hash", sha256(provided))
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!keyRow || keyRow.revoked_at || (keyRow.expires_at && new Date(keyRow.expires_at).getTime() < Date.now())) {
    return NextResponse.json({ error: "Invalid or revoked API key." }, { status: 401 });
  }
  if (!(keyRow.scopes || []).includes("wallet:read")) {
    return NextResponse.json({ error: "This API key does not have the wallet:read scope." }, { status: 403 });
  }

  await admin.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", keyRow.id);

  const [{ data: wallet }, { data: txs }] = await Promise.all([
    admin.from("wallets").select("balance, currency, updated_at").eq("user_id", keyRow.user_id).maybeSingle(),
    admin
      .from("wallet_transactions")
      .select("reference, category, kind, amount, status, description, created_at")
      .eq("user_id", keyRow.user_id)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  return NextResponse.json({
    balance: Number(wallet?.balance ?? 0),
    currency: wallet?.currency || "NGN",
    updatedAt: wallet?.updated_at || null,
    recentTransactions: (txs || []).map((t: any) => ({
      reference: t.reference,
      category: t.category,
      kind: t.kind,
      amount: Number(t.amount),
      status: t.status,
      description: t.description,
      createdAt: t.created_at,
    })),
  });
}
