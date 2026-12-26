// POST /api/paystack/webhook — set this URL in Paystack dashboard → Settings → Webhooks.
// charge.success credits the wallet even if the browser never returns.
// Signature: HMAC-SHA512 of the raw body with PAYSTACK_SECRET_KEY
// (or PAYSTACK_WEBHOOK_SECRET when configured separately).
// Dedicated-account (DVA) transfers arrive on the same endpoint as
// charge.success with channel "dedicated_nuban" — identified by the
// Paystack customer_code, never by anything the browser sends.
import { NextResponse } from "next/server";
import { paystackLive, verifyPaystackWebhook } from "@/lib/paystack";
import { creditWallet } from "@/lib/wallet-server";
import { processDvaCharge, findUserByDvaCharge } from "@/lib/paystack-dva";
import { supabaseAdmin } from "@/lib/supabase";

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

    // Dedicated Virtual Account deposit: bank transfer into the customer's
    // Paystack DVA. Identify the wallet from Paystack's own customer_code.
    const chargeChannel = String(d.channel || d.authorization?.channel || "");
    if (chargeChannel === "dedicated_nuban") {
      try {
        const result = await processDvaCharge(d);
        console.log("[paystack webhook] DVA deposit", result, { reference: d.reference });
        return NextResponse.json({ received: true, dva: result });
      } catch (e: any) {
        // 500 → Paystack retries; the payment_transactions claim + wallet
        // RPC idempotency keys make every retry safe. Requery reconciles
        // anything that still slips through.
        console.error("[paystack webhook] DVA deposit processing failed", { reference: d.reference, error: e?.message || e });
        return NextResponse.json({ error: "DVA deposit processing failed — please retry" }, { status: 500 });
      }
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
  } else if (event?.event === "charge.failed" && event.data) {
    // A failed DVA transfer never credits — just record it for history.
    const d = event.data;
    const chargeChannel = String(d.channel || d.authorization?.channel || "");
    if (chargeChannel === "dedicated_nuban" && String(d.currency || "NGN").toUpperCase() === "NGN") {
      try {
        const owner = await findUserByDvaCharge(d);
        const admin = supabaseAdmin();
        if (owner && admin && d.reference) {
          await admin.from("payment_transactions").upsert(
            {
              user_id: owner.userId,
              provider: "paystack",
              external_reference: String(d.reference),
              amount: Number(d.amount || 0) / 100,
              currency: "NGN",
              payment_channel: "dedicated_nuban",
              status: "failed",
              webhook_event_id: String(d.reference),
              failure_reason: String(d.gateway_response || "Payment failed").slice(0, 500),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "provider,external_reference", ignoreDuplicates: true }
          );
        }
      } catch (e: any) {
        console.error("[paystack webhook] DVA charge.failed record failed:", e?.message || e);
      }
    }
    return NextResponse.json({ received: true });
  } else if (event?.event === "dedicatedaccount.assign.success" || event?.event === "dedicatedaccount.assign.failed") {
    // Async allocation lifecycle (used by /assign flows; our customer flow
    // allocates synchronously, but keep the stored row consistent if
    // Paystack ever completes an assignment asynchronously).
    const d = event.data || {};
    const dva = d.dedicated_account || {};
    const customerCode = d.customer?.customer_code || dva.customer?.customer_code;
    try {
      const admin = supabaseAdmin();
      if (admin) {
        const patch: Record<string, any> = { updated_at: new Date().toISOString() };
        if (event.event === "dedicatedaccount.assign.success") {
          patch.status = "active";
          patch.allocation_error = null;
          if (dva.account_number) patch.account_number = dva.account_number;
          if (dva.account_name) patch.account_name = dva.account_name;
          if (dva.bank?.name) patch.bank_name = dva.bank.name;
          if (dva.bank?.id != null) patch.bank_id = String(dva.bank.id);
          if (dva.bank?.slug) patch.bank_slug = dva.bank.slug;
          if (dva.id != null) patch.provider_account_id = String(dva.id);
          if (customerCode) patch.provider_customer_code = customerCode;
          patch.allocated_at = dva.assignment?.assigned_at || dva.created_at || new Date().toISOString();
        } else {
          patch.status = "failed";
          patch.allocation_error = "Paystack dedicated account assignment failed";
        }
        let q = admin.from("virtual_accounts").update(patch).eq("provider", "paystack");
        if (dva.id != null) {
          const { data: byId } = await q.eq("provider_account_id", String(dva.id)).select("id");
          if (!byId?.length && customerCode) {
            await admin.from("virtual_accounts").update(patch).eq("provider", "paystack").eq("provider_customer_code", customerCode);
          }
        } else if (customerCode) {
          await q.eq("provider_customer_code", customerCode);
        }
      }
      return NextResponse.json({ received: true });
    } catch (e: any) {
      console.error("[paystack webhook] dedicatedaccount.assign handling failed:", e?.message || e);
      return NextResponse.json({ error: "assign handling failed — please retry" }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
