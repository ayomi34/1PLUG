// GET/POST /api/palmpay/virtual-account — the signed-in user's own dedicated
// PalmPay virtual account (one per user).
//
// GET  → { configured, kycVerified, kycIdType, account | null }
// POST → creates the account on demand. PalmPay requires the customer's BVN
//        (identityType "personal") or NIN ("personal_nin") plus matching legal
//        name, so creation is only offered once the user's OnePlug KYC is
//        verified. The accountReference is deterministic per user
//        (PLUG-PALMPAY-<uuid>) and is how pay-in webhooks find the wallet owner.
// Until PalmPay business access is activated (PALMPAY_APP_ID /
// PALMPAY_PRIVATE_KEY on the server), POST returns 503 and the UI shows the
// account as "coming soon" — Paystack funding keeps working meanwhile.
import { NextResponse } from "next/server";
import { supabaseAdmin, getUserFromRequest } from "@/lib/supabase";
import { palmpayConfigured, palmpayWebhookConfigured, palmpayCreateVirtualAccount, PalmPayError } from "@/lib/palmpay";
import { getGateways } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const accountReferenceFor = (userId: string) => `PLUG-PALMPAY-${userId}`;

function shape(row: any) {
  if (!row) return null;
  return {
    userId: row.user_id,
    accountNumber: row.virtual_account_no || null,
    accountName: row.virtual_account_name || null,
    bankName: row.bank_name || "PalmPay",
    accountReference: row.account_reference,
    status: row.status,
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
  const [{ data: acct }, { data: kyc }] = await Promise.all([
    admin.from("palmpay_virtual_accounts").select("*").eq("user_id", user.id).maybeSingle(),
    admin.from("kyc_verifications").select("status, id_type").eq("user_id", user.id).maybeSingle(),
  ]);
  return NextResponse.json({
    configured: palmpayConfigured(),
    webhookConfigured: palmpayWebhookConfigured(),
    kycVerified: kyc?.status === "verified",
    kycIdType: kyc?.id_type || null,
    account: shape(acct),
  });
}

export async function POST(req: Request) {
  const { admin, user, resp } = await loadOwn(req);
  if (resp) return resp;
  if (!(await getGateways()).palmpay.enabled) {
    return NextResponse.json({ error: "PalmPay funding is temporarily unavailable." }, { status: 503 });
  }

  if (!palmpayConfigured()) {
    return NextResponse.json(
      { error: "PalmPay dedicated accounts are not activated yet. Paystack funding below works now.", code: "palmpay_not_configured", configured: false },
      { status: 503 }
    );
  }

  const { data: existing } = await admin
    .from("palmpay_virtual_accounts")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (existing?.virtual_account_no) {
    return NextResponse.json({ account: shape(existing), existing: true });
  }

  const { data: kyc } = await admin
    .from("kyc_verifications")
    .select("status, legal_name, id_type, id_number")
    .eq("user_id", user.id)
    .maybeSingle();
  const legalName = String(kyc?.legal_name || "").trim();
  const idNumber = String(kyc?.id_number || "").replace(/\D/g, "");
  if (kyc?.status !== "verified" || !legalName || !/^\d{11}$/.test(idNumber) || !["bvn", "nin"].includes(String(kyc?.id_type))) {
    return NextResponse.json(
      { error: "Verify your KYC with your BVN or NIN first — PalmPay needs it to issue your dedicated account number.", code: "kyc_required" },
      { status: 422 }
    );
  }

  const identityType = kyc.id_type === "bvn" ? "personal" : "personal_nin";
  const accountReference = existing?.account_reference || accountReferenceFor(user.id);
  const now = new Date().toISOString();

  // Record the attempt first (deterministic reference) so retries/webhooks
  // always map back to this user.
  const { error: upsertError } = await admin.from("palmpay_virtual_accounts").upsert(
    {
      user_id: user.id,
      account_reference: accountReference,
      identity_type: identityType,
      customer_name: legalName,
      email: user.email,
      status: "Creating",
      updated_at: now,
    },
    { onConflict: "user_id" }
  );
  if (upsertError) return NextResponse.json({ error: upsertError.message }, { status: 500 });

  try {
    const { account, raw } = await palmpayCreateVirtualAccount({
      virtualAccountName: legalName,
      identityType: identityType as "personal" | "personal_nin",
      licenseNumber: idNumber,
      customerName: legalName,
      email: user.email,
      accountReference,
    });
    const cleanRaw = raw?.data ? { ...raw, data: { ...raw.data, licenseNumber: undefined } } : raw;
    const status = ["Enabled", "Disabled", "Deleted"].includes(account.status) ? account.status : "Enabled";
    const { data: saved, error: saveError } = await admin
      .from("palmpay_virtual_accounts")
      .update({
        virtual_account_no: account.virtualAccountNo,
        virtual_account_name: account.virtualAccountName,
        status,
        provider_response: cleanRaw,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .select("*")
      .single();
    if (saveError) return NextResponse.json({ error: saveError.message }, { status: 500 });
    return NextResponse.json({ account: shape(saved) }, { status: 201 });
  } catch (e: any) {
    await admin
      .from("palmpay_virtual_accounts")
      .update({
        status: "Failed",
        provider_response: { error: String(e?.message || e), respCode: (e as PalmPayError)?.respCode || null },
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);
    return NextResponse.json(
      { error: `PalmPay could not create your account: ${String(e?.message || e)}. Check that your KYC name matches your BVN/NIN record, then try again.` },
      { status: 502 }
    );
  }
}
