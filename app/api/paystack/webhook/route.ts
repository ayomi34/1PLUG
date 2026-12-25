// POST /api/paystack/webhook — set this URL in Paystack dashboard → Settings → Webhooks.
// charge.success credits the wallet even if the browser never returns.
// Signature: HMAC-SHA512 of the raw body with PAYSTACK_SECRET_KEY.
import { NextResponse } from "next/server";
import { paystackLive, verifyPaystackWebhook } from "@/lib/paystack";
import { creditWallet } from "@/lib/wallet-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const raw = await req.text();
  if (!paystackLive()) {
    return NextResponse.json({ error: "Paystack is not configured on the server (PAYSTACK_SECRET_KEY)" }, { status: 503 });
  }

  const sig = req.headers.get("x-paystack-signature");
  if (!verifyPaystackWebhook(raw, sig)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (event?.event === "charge.success" && event.data) {
    const d = event.data;
    // Only NGN wallet-funding charges are ours to credit.
    if (d.currency && String(d.currency).toUpperCase() !== "NGN") {
      return NextResponse.json({ received: true, ignored: "non-NGN" });
    }
    if (d.metadata?.channel && String(d.metadata.channel) !== "wallet_funding") {
      return NextResponse.json({ received: true, ignored: "non-wallet-funding" });
    }
    const userId = String(d.metadata?.user_id || "");
    const reference = String(d.reference || "");
    const amountNaira = Number(d.amount || 0) / 100;
    if (!userId || !reference || !(amountNaira > 0)) {
      // Never silently 200 a paid charge we cannot credit: a 500 makes
      // Paystack retry the delivery and flags it in the dashboard instead
      // of dropping the customer's money on the floor.
      console.error("[paystack webhook] charge.success missing credit fields", { reference, amountNaira, hasUserId: !!userId });
      return NextResponse.json({ error: "charge.success missing user_id/reference/amount" }, { status: 500 });
    }
    const credited = await creditWallet(userId, amountNaira, reference, "Paystack wallet funding (webhook)", {
      notifyDeposit: true,
      depositSource: "Paystack wallet funding",
    });
    if (!credited) {
      console.error("[paystack webhook] wallet credit failed for", reference);
      return NextResponse.json({ error: "wallet credit failed — please retry" }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
