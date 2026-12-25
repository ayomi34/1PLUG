// POST /api/paystack/initialize { amount, email }
// Starts a real Paystack wallet-funding payment. Live-only: when Paystack
// is not configured the request fails with 503 — no simulated funding.
import { NextResponse } from "next/server";
import { paystackLive, paystackInitialize, newFundingReference } from "@/lib/paystack";
import { getUserFromRequest } from "@/lib/wallet-server";
import { getGateways, getPlatform } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const amount = Number(body.amount || 0);
  const platform = await getPlatform();
  if (platform.maintenanceMode)
    return NextResponse.json({ error: platform.maintenanceMessage || "Maintenance in progress. Please try again shortly." }, { status: 503 });
  const gateways = await getGateways();
  if (!gateways.paystack.enabled)
    return NextResponse.json({ error: "Wallet funding is temporarily unavailable." }, { status: 503 });
  const minFunding = Math.max(100, platform.minFundingNgn || 100);
  if (!amount || amount < minFunding)
    return NextResponse.json({ error: `Minimum funding amount is ₦${minFunding.toLocaleString()}` }, { status: 400 });
  if (platform.maxFundingNgn > 0 && amount > platform.maxFundingNgn)
    return NextResponse.json({ error: `Maximum funding amount is ₦${platform.maxFundingNgn.toLocaleString()}` }, { status: 400 });

  if (!paystackLive()) {
    return NextResponse.json({ error: "Paystack is not configured on the server (PAYSTACK_SECRET_KEY)" }, { status: 503 });
  }

  const user = await getUserFromRequest(req);
  // Never create a payment without a known wallet owner: an orphan payment
  // (user_id null) cannot be credited automatically afterwards.
  if (!user) return NextResponse.json({ error: "You must be logged in to fund your wallet — please log in again and retry" }, { status: 401 });
  // The payee email on the Paystack charge is always the logged-in
  // account's own email — a body-supplied address could spoof receipts
  // or misdirect payment notifications.
  const email = String(user.email || "customer@example.com");
  const reference = newFundingReference();

  // Callback must return the browser to the SAME host it is using right now
  // (preview or production). A stale NEXT_PUBLIC_SITE_URL (e.g. localhost
  // in preview) would strand the customer after paying, so the env origin
  // is only honoured when its host matches the request host.
  const fwdHost = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0].trim();
  const fwdProto = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim() || (fwdHost.includes("localhost") || fwdHost.includes("127.0.0.1") ? "http" : "https");
  const requestOrigin = fwdHost ? `${fwdProto}://${fwdHost}` : new URL(req.url).origin;
  let origin = requestOrigin;
  const envOrigin = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  try { if (envOrigin && new URL(envOrigin).host === new URL(requestOrigin).host) origin = envOrigin; } catch { /* keep request origin */ }
  try {
    const { authorizationUrl } = await paystackInitialize({
      email,
      amountNaira: amount,
      reference,
      callbackUrl: `${origin.replace(/\/$/, "")}/dashboard?funded=1&reference=${reference}`,
      metadata: { user_id: user.id, channel: "wallet_funding" },
    });
    return NextResponse.json({ reference, authorization_url: authorizationUrl, amount });
  } catch (e) {
    return NextResponse.json({ error: "Paystack initialise failed: " + String(e) }, { status: 502 });
  }
}
