// POST /api/payme — PayMe wallet-to-wallet transfer (scan & pay).
// Body: { code, amount, pin, reference? }
// The payer's 4-digit transaction PIN is verified first, then the atomic
// vtu_payme_transfer RPC debits the payer and credits the payee in one
// database transaction, idempotent by reference (safe to retry).
import { NextResponse } from "next/server";
import { supabaseAdmin, getUserFromRequest } from "@/lib/supabase";
import { verifyTransactionPin } from "@/lib/pin";
import { getPlatform } from "@/lib/settings";
import { formatNgn } from "@/lib/site";
import { isRateLimited } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REF_RE = /^[A-Za-z0-9-_]{6,64}$/;
const newRef = () =>
  `PLUG-PAYME-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
const firstName = (n: string | null | undefined) =>
  (n || "").trim().split(/\s+/)[0] || "OnePlug User";

export async function POST(req: Request) {
  const admin = supabaseAdmin();
  if (!admin) {
    return NextResponse.json({ ok: false, code: "UNAVAILABLE", error: "Accounts are not configured on the server yet." }, { status: 503 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, code: "BAD_JSON", error: "Invalid request." }, { status: 400 });
  }

  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ ok: false, code: "UNAUTHENTICATED", error: "You must be logged in to make a payment." }, { status: 401 });
  }
  if (await isRateLimited(req, "payme", 30, 3600, `payme:${user.id}`)) {
    return NextResponse.json({ ok: false, code: "RATE_LIMITED", error: "Too many payment attempts — please wait a bit and try again." }, { status: 429 });
  }

  const code = String(body.code || "").replace(/\D/g, "");
  if (!/^\d{8}$/.test(code)) {
    return NextResponse.json({ ok: false, code: "INVALID_CODE", error: "Enter the recipient's 8-digit PayMe code." }, { status: 400 });
  }

  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ ok: false, code: "INVALID_AMOUNT", error: "Enter a valid amount." }, { status: 400 });
  }
  const platform = await getPlatform();
  const maxTx = platform.maxPurchaseNgn > 0 ? platform.maxPurchaseNgn : Number(process.env.MAX_TX_AMOUNT_NGN || 500000);
  const minTx = Math.max(50, platform.minPurchaseNgn || 50);
  if (amount < minTx) {
    return NextResponse.json({ ok: false, code: "AMOUNT_TOO_SMALL", error: `Minimum PayMe payment is ${formatNgn(minTx)}.` }, { status: 400 });
  }
  if (amount > maxTx) {
    return NextResponse.json({ ok: false, code: "AMOUNT_TOO_LARGE", error: `Maximum payment is ${formatNgn(maxTx)}.` }, { status: 400 });
  }
  if (platform.maintenanceMode) {
    return NextResponse.json({ ok: false, code: "MAINTENANCE", error: platform.maintenanceMessage || "Payments are temporarily unavailable. Please try again shortly." }, { status: 503 });
  }

  const { data: payee, error: payeeErr } = await admin
    .from("profiles")
    .select("id, full_name, user_code")
    .eq("user_code", code)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (payeeErr || !payee) {
    return NextResponse.json({ ok: false, code: "PAYEE_NOT_FOUND", error: "We couldn't find a OnePlug user with that code. Check the code and try again." }, { status: 404 });
  }
  if (payee.id === user.id) {
    return NextResponse.json({ ok: false, code: "SELF_PAY", error: "You can't pay yourself. Share your own PayMe QR to receive money." }, { status: 400 });
  }

  const pinCheck = await verifyTransactionPin(user.id, String(body.pin || ""));
  if (!pinCheck.ok) {
    return NextResponse.json({ ok: false, code: pinCheck.code, error: pinCheck.error }, { status: pinCheck.status });
  }

  const { data: payerProfile } = await admin
    .from("profiles")
    .select("full_name, user_code")
    .eq("id", user.id)
    .maybeSingle();

  const payeeName = firstName(payee.full_name);
  const payerName = firstName(payerProfile?.full_name);
  const payerCode = String(payerProfile?.user_code || "");
  const reference =
    typeof body.reference === "string" && REF_RE.test(body.reference) ? body.reference : newRef();

  const { data, error } = await admin.rpc("vtu_payme_transfer", {
    p_payer: user.id,
    p_payee: payee.id,
    p_amount: amount,
    p_reference: reference,
    p_payer_description: `PayMe to ${payeeName}`,
    p_payee_description: `PayMe from ${payerName}`,
    p_payer_recipient: payee.user_code,
    p_payee_recipient: payerCode,
    p_meta: {
      payee_id: payee.id,
      payee_code: payee.user_code,
      payee_name: payeeName,
      payer_id: user.id,
      payer_code: payerCode,
      payer_name: payerName,
    },
  });
  if (error) {
    console.error("[payme] transfer rpc failed:", error.message);
    return NextResponse.json({ ok: false, code: "TRANSFER_FAILED", error: "We couldn't complete this payment. Please try again." }, { status: 500 });
  }

  if (!data?.ok) {
    if (data?.error === "insufficient_balance") {
      return NextResponse.json(
        { ok: false, code: "INSUFFICIENT_BALANCE", error: `Insufficient wallet balance. Your balance is ${formatNgn(Number(data.balance || 0))} — fund your wallet and try again.` },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: false, code: "TRANSFER_FAILED", error: "We couldn't complete this payment. Please try again." }, { status: 400 });
  }

  let balance = Number(data.balance ?? NaN);
  if (!Number.isFinite(balance)) {
    const { data: wallet } = await admin.from("wallets").select("balance").eq("user_id", user.id).maybeSingle();
    balance = wallet ? Number(wallet.balance) : 0;
  }

  return NextResponse.json({
    ok: true,
    duplicate: !!data.duplicate,
    amount,
    reference,
    balance,
    payee: { name: payeeName, code: payee.user_code },
  });
}
