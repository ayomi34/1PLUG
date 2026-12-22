// POST /api/paystack/verify { reference }
// Verifies the payment with Paystack and credits the wallet (idempotent by
// reference). Live-only: an unconfigured server returns 503, never a
// fake confirmation.
import { NextResponse } from "next/server";
import { paystackLive, paystackVerify } from "@/lib/paystack";
import { creditWallet, getUserFromRequest } from "@/lib/wallet-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const reference = String(body.reference || "");
  if (!reference) return NextResponse.json({ error: "reference is required" }, { status: 400 });

  if (!paystackLive()) {
    return NextResponse.json({ error: "Paystack is not configured on the server (PAYSTACK_SECRET_KEY)" }, { status: 503 });
  }

  try {
    const v = await paystackVerify(reference);
    if (!v.success) return NextResponse.json({ success: false, error: "Payment not successful" }, { status: 422 });
    // Fall back to the logged-in session if the transaction metadata has
    // no user_id (e.g. created before initialize enforced login).
    const sessionUser = await getUserFromRequest(req).catch(() => null);
    const userId = String(v.metadata?.user_id || sessionUser?.id || "");
    const credited = userId ? await creditWallet(userId, v.amountNaira, reference, "Paystack wallet funding") : false;
    return NextResponse.json({ success: true, reference, amountNaira: v.amountNaira, credited });
  } catch (e) {
    return NextResponse.json({ error: "Paystack verification failed: " + String(e) }, { status: 502 });
  }
}
