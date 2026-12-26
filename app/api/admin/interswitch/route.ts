// Admin-only Interswitch diagnostics (sandbox bring-up tooling).
// GET  → config status (never secrets)
// POST { action }:
//   categories | billers {categoryId?} | paymentItems {billerId}
//   validate {paymentCode, customerId, amountKobo?}
//   query {requestReference}
//   pay {paymentCode, customerId, customerMobile, amountKobo, requestReference?, confirm:"SANDBOX_PAY"}
// The pay action is hard-gated to the sandbox environment: once live
// credentials are configured (INTERSWITCH_ENV=production) this route can
// no longer move money — real payments will go through the pay route only.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import {
  interswitchConfig, iswGetCategories, iswGetBillers, iswGetPaymentItems,
  iswValidateCustomer, iswPayBill, iswQueryTransaction, iswMakeRequestReference,
} from "@/lib/interswitch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errOut(e: any) {
  return NextResponse.json(
    { error: e?.message || "Interswitch request failed", responseCode: e?.responseCode || undefined },
    { status: e?.status && e.status >= 400 && e.status < 600 ? e.status : 502 }
  );
}

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const cfg = interswitchConfig();
  return NextResponse.json({
    configured: cfg.configured,
    env: cfg.env,
    baseUrl: cfg.baseUrl,
    terminalId: cfg.terminalId || null,
    referencePrefix: cfg.referencePrefix || null,
  });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });

  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const action = String(body?.action || "");

  try {
    if (action === "categories") {
      const categories = await iswGetCategories();
      return NextResponse.json({ ok: true, categories });
    }
    if (action === "billers") {
      const categoryId = body?.categoryId != null ? Number(body.categoryId) : undefined;
      const billers = await iswGetBillers(categoryId);
      return NextResponse.json({ ok: true, count: billers.length, billers: billers.slice(0, 300) });
    }
    if (action === "paymentItems") {
      const billerId = Number(body?.billerId);
      if (!billerId) return NextResponse.json({ error: "billerId is required" }, { status: 400 });
      const items = await iswGetPaymentItems(billerId);
      return NextResponse.json({ ok: true, count: items.length, items: items.slice(0, 300) });
    }
    if (action === "validate") {
      if (!body?.paymentCode || !body?.customerId) return NextResponse.json({ error: "paymentCode and customerId are required" }, { status: 400 });
      const v = await iswValidateCustomer({
        paymentCode: String(body.paymentCode), customerId: String(body.customerId),
        amountKobo: body.amountKobo ? String(body.amountKobo) : undefined,
      });
      return NextResponse.json({ ok: true, success: v.success, responseCode: v.responseCode, responseDescription: v.responseDescription, fullName: v.fullName, amountKobo: v.amountKobo, amountType: v.amountType, surchargeKobo: v.surchargeKobo });
    }
    if (action === "query") {
      if (!body?.requestReference) return NextResponse.json({ error: "requestReference is required" }, { status: 400 });
      const q = await iswQueryTransaction(String(body.requestReference));
      return NextResponse.json({ ok: true, status: q.status, rawStatus: q.rawStatus, responseCode: q.responseCode, transactionRef: q.transactionRef });
    }
    if (action === "pay") {
      const cfg = interswitchConfig();
      if (cfg.env !== "sandbox") {
        return NextResponse.json({ error: "Diagnostic payments are disabled in production. Interswitch payments must go through the normal vending flow." }, { status: 403 });
      }
      if (body?.confirm !== "SANDBOX_PAY") {
        return NextResponse.json({ error: "Sandbox payment requires confirm: \"SANDBOX_PAY\"" }, { status: 400 });
      }
      if (!body?.paymentCode || !body?.customerId || !body?.customerMobile || !body?.amountKobo) {
        return NextResponse.json({ error: "paymentCode, customerId, customerMobile and amountKobo are required" }, { status: 400 });
      }
      const p = await iswPayBill({
        paymentCode: String(body.paymentCode), customerId: String(body.customerId),
        customerMobile: String(body.customerMobile), amountKobo: String(body.amountKobo),
        customerEmail: body.customerEmail ? String(body.customerEmail) : undefined,
        requestReference: body.requestReference ? String(body.requestReference) : iswMakeRequestReference(),
      });
      return NextResponse.json({
        ok: true, success: p.success, responseCode: p.responseCode, responseDescription: p.responseDescription,
        transactionRef: p.transactionRef, requestReference: p.requestReference,
        rechargePin: p.rechargePin || undefined, approvedAmountKobo: p.approvedAmountKobo || undefined,
      });
    }
    return NextResponse.json({ error: `Unknown action: ${action || "(empty)"}` }, { status: 400 });
  } catch (e: any) {
    return errOut(e);
  }
}
