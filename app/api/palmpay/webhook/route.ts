// POST /api/palmpay/webhook — PalmPay Virtual Account pay-in notifications.
// Configure this URL in PalmPay Business → Pay-In → Virtual Account → Webhook
// (Notify URL): https://1plug.vercel.app/api/palmpay/webhook
//
// PalmPay signs callbacks with SHA1WithRSA over MD5(sorted params) using its
// platform key — verified here with PALMPAY_PUBLIC_KEY before anything is
// credited. Only orderStatus 1 (Success) credits. The wallet credit is
// idempotent by PalmPay order number, so PalmPay retries never double-credit.
// Success must be the plain string `success` (docs: anything else retries).
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { palmpayWebhookConfigured, palmpayVerify, palmpayOrderDetail } from "@/lib/palmpay";
import { creditWallet } from "@/lib/wallet-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const plain = (body: string, status = 200) =>
  new NextResponse(body, { status, headers: { "Content-Type": "text/plain" } });

export async function POST(req: NextRequest) {
  if (!palmpayWebhookConfigured()) {
    return plain("error: not configured", 503);
  }
  const admin = supabaseAdmin();
  if (!admin) return plain("error: accounts unavailable", 503);

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return plain("error: invalid json", 400);
  }

  const sign = String(payload?.sign || "");
  if (!sign || !palmpayVerify(payload, sign)) {
    console.warn("[palmpay] webhook signature verification failed");
    return plain("error: invalid signature", 401);
  }

  // VA order statuses: 0 Init, 1 Success (only notified status), 2 Failed, 3 Processing.
  const orderStatus = Number(payload?.orderStatus);
  if (orderStatus !== 1) return plain("success");

  const orderNo = String(payload?.orderNo || "").trim();
  const virtualAccountNo = String(payload?.virtualAccountNo || "").trim();
  const accountReference = String(payload?.accountReference || "").trim();
  const amountKobo = Number(payload?.orderAmount || 0);
  const currency = String(payload?.currency || "NGN").toUpperCase();
  if (!orderNo || !(virtualAccountNo || accountReference) || !Number.isFinite(amountKobo) || amountKobo <= 0 || currency !== "NGN") {
    return plain("error: incomplete notification", 400);
  }

  // Find the wallet owner from our deterministic account reference first,
  // then by account number. A genuinely unknown account is acked (success)
  // so PalmPay stops retrying a deposit that isn't ours; a DB error is not.
  let query = admin.from("palmpay_virtual_accounts").select("user_id, virtual_account_no, account_reference");
  query = accountReference
    ? query.eq("account_reference", accountReference)
    : query.eq("virtual_account_no", virtualAccountNo);
  const { data: acct, error: lookupError } = await query.maybeSingle();
  if (lookupError) {
    console.error("[palmpay] account lookup failed:", lookupError.message);
    return plain("error: lookup failed", 500);
  }
  if (!acct) {
    console.warn(`[palmpay] pay-in for unknown account ref=${accountReference} va=${virtualAccountNo} order=${orderNo} — ignoring`);
    return plain("success");
  }
  if (virtualAccountNo && acct.virtual_account_no && acct.virtual_account_no !== virtualAccountNo) {
    console.error(`[palmpay] VA mismatch order=${orderNo}: payload ${virtualAccountNo} vs stored ${acct.virtual_account_no}`);
    return plain("error: account mismatch", 409);
  }

  // Independent confirmation when PalmPay's order endpoint answers: a
  // successful lookup that disagrees (status/amount/account) blocks the
  // credit. If the lookup itself is unavailable, the verified signature
  // still carried the credit.
  try {
    const detail = await palmpayOrderDetail(orderNo);
    const disagrees =
      detail.orderStatus !== 1 ||
      detail.orderAmountKobo !== amountKobo ||
      (detail.virtualAccountNo || virtualAccountNo) !== virtualAccountNo ||
      (accountReference && detail.accountReference && detail.accountReference !== accountReference);
    if (disagrees) {
      console.error(`[palmpay] order detail disagrees for ${orderNo}; not crediting`, detail.raw);
      return plain("error: confirmation mismatch", 409);
    }
  } catch (e: any) {
    console.warn(`[palmpay] order requery unavailable for ${orderNo} (${e?.message || e}); crediting on verified signature`);
  }

  const amountNaira = amountKobo / 100;
  const reference = `PLUG-PALMPAY-${orderNo.replace(/[^A-Za-z0-9-]/g, "")}`;
  const ok = await creditWallet(acct.user_id, amountNaira, reference, "PalmPay bank transfer funding", {
    notifyDeposit: true,
    depositSource: "PalmPay bank transfer",
  });
  if (!ok) return plain("error: credit failed", 500);
  return plain("success");
}
