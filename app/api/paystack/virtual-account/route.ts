// GET/POST /api/paystack/virtual-account — the signed-in customer's own
// persistent Paystack Dedicated Virtual Account (one per customer).
//
// GET  → { configured, environment, gatewayEnabled, limits, account, recent }
//        Never creates anything. `account` is null until allocation succeeds.
// POST → allocates the account on demand (idempotent: an existing active
//        account is returned as-is; allocation is rate-limited per user).
//        Deposits into the account are credited ONLY by the signed
//        /api/paystack/webhook — nothing here can move money.
import { NextResponse } from "next/server";
import { supabaseAdmin, getUserFromRequest } from "@/lib/supabase";
import { paystackLive, paystackEnvironment, paystackPublicKeyConfigured, paystackWebhookSecretConfigured } from "@/lib/paystack";
import { ensurePaystackDva, shapeVirtualAccount, requeryCustomerDva } from "@/lib/paystack-dva";
import { getGateways, getPlatform } from "@/lib/settings";
import { isRateLimited, rateLimitResponse } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function shapeFunding(row: any) {
  return {
    id: row.id,
    reference: row.external_reference,
    amount: Number(row.amount || 0),
    currency: row.currency || "NGN",
    provider: row.provider,
    method: "Bank transfer (dedicated account)",
    channel: row.payment_channel || null,
    status: row.status,
    failureReason: row.failure_reason || null,
    paidAt: row.paid_at || null,
    createdAt: row.created_at,
  };
}

async function loadOwn(req: Request) {
  const admin = supabaseAdmin();
  if (!admin) return { admin: null as any, user: null as any, resp: NextResponse.json({ error: "Accounts are not configured on the server yet." }, { status: 503 }) };
  const user = await getUserFromRequest(req);
  if (!user) return { admin, user: null as any, resp: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  return { admin, user, resp: null as any };
}

export async function GET(req: Request) {
  const { admin, user, resp } = await loadOwn(req);
  if (resp) return resp;

  const [{ data: acct }, { data: recent }, gateways, platform] = await Promise.all([
    admin.from("virtual_accounts").select("*").eq("user_id", user.id).eq("provider", "paystack").maybeSingle(),
    admin.from("payment_transactions").select("*").eq("user_id", user.id).eq("provider", "paystack").order("created_at", { ascending: false }).limit(5),
    getGateways(),
    getPlatform(),
  ]);

  return NextResponse.json({
    configured: paystackLive(),
    environment: paystackEnvironment(),
    publicKeyConfigured: paystackPublicKeyConfigured(),
    webhookSecretConfigured: paystackWebhookSecretConfigured(),
    gatewayEnabled: !!gateways.paystack?.enabled,
    limits: {
      minFundingNgn: Number(platform.minFundingNgn || 100),
      maxFundingNgn: Number(platform.maxFundingNgn || 0),
    },
    account: shapeVirtualAccount(acct),
    recent: (recent || []).map(shapeFunding),
  });
}

export async function POST(req: Request) {
  const { admin, user, resp } = await loadOwn(req);
  if (resp) return resp;

  if (!(await getGateways()).paystack.enabled) {
    return NextResponse.json({ error: "Paystack funding is temporarily unavailable. Please try again later." }, { status: 503 });
  }
  if (!paystackLive()) {
    return NextResponse.json(
      { error: "Bank-transfer funding is not activated yet. Card funding below works now.", code: "paystack_not_configured", configured: false },
      { status: 503 }
    );
  }

  // Idempotent fast path: never call Paystack again once active.
  const { data: existing } = await admin
    .from("virtual_accounts")
    .select("*")
    .eq("user_id", user.id)
    .eq("provider", "paystack")
    .maybeSingle();
  if (existing?.status === "active" && existing.account_number) {
    return NextResponse.json({ account: shapeVirtualAccount(existing), existing: true });
  }

  if (await isRateLimited(req, "paystack-dva-create", 5, 600, user.id)) return rateLimitResponse();

  const result = await ensurePaystackDva(user);
  if ("error" in result) {
    return NextResponse.json({ error: result.error, code: "dva_allocation_failed" }, { status: result.status });
  }
  return NextResponse.json({ account: result.account, existing: false });
}

/** POST { action:"requery" } on this route reconciles missed deposits. */
export async function PATCH(req: Request) {
  const { user, resp } = await loadOwn(req);
  if (resp) return resp;
  if (await isRateLimited(req, "paystack-dva-requery", 2, 600, user.id)) return rateLimitResponse();
  const r = await requeryCustomerDva(user.id);
  if (!r.ok) return NextResponse.json({ error: r.error || "Could not check for pending transfers." }, { status: 502 });
  return NextResponse.json({ ok: true, message: "Checking for pending transfers — any confirmed deposit will appear in your history shortly." });
}
