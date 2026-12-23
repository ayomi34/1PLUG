// POST /api/smeplug/webhook — SMEPlug transaction callbacks.
// SMEPlug webhooks are unsigned, so a callback is treated only as a hint:
// the status is always re-verified against SMEPlug's requery endpoint
// before a wallet transaction is completed or refunded. That way a forged
// or replayed callback can never move money — only SMEPlug's own record can.
// Set this URL in SMEPlug dashboard → Settings → API → Webhook URL:
//   https://1plug.vercel.app/api/smeplug/webhook
import { NextResponse } from "next/server";
import { smeRequery } from "@/lib/smeplug";
import { completeTransaction, failAndRefund } from "@/lib/wallet-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ status: true, msg: "SMEPlug webhook endpoint active" });
}

export async function POST(req: Request) {
  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ status: false, msg: "Invalid webhook payload" }, { status: 400 });
  }

  // Official format: { transaction: { status, reference, customer_reference, … } }
  // Flat format also seen: { reference, customer_reference, status }
  const tx = payload?.transaction && typeof payload.transaction === "object" ? payload.transaction : payload;
  const ref = String(tx?.customer_reference || tx?.reference || "").trim();
  if (!ref) {
    return NextResponse.json({ status: false, msg: "Missing transaction reference" }, { status: 400 });
  }

  try {
    const verdict = await smeRequery(ref);
    if (verdict.status === "completed") {
      await completeTransaction({
        reference: ref,
        status: "completed",
        description: "SMEPlug webhook — delivered",
        providerStatus: "delivered",
        providerResponse: verdict.raw,
      });
    } else if (verdict.status === "failed") {
      await failAndRefund({
        reference: ref,
        description: "SMEPlug webhook — failed, refunded",
        providerStatus: "failed",
        providerResponse: verdict.raw,
      });
    }
    // pending/unknown: leave the transaction untouched; cron recheck will
    // settle it if SMEPlug later reports a final status.
  } catch (e) {
    console.error(`[smeplug-webhook] handling ${ref} failed:`, e);
  }

  return NextResponse.json({ status: true, msg: "Webhook received and processed successfully" });
}
