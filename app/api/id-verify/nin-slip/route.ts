// POST /api/id-verify/nin-slip — paid NIN slip purchase (MZ-style ID Verify).
// Body: { method: "nin" (By Phone disabled), slipType: "information"|"regular"|"standard"|"premium",
//         idNumber, consent: true }
// Flow mirrors /api/vtpass/pay: validate → server-side sell price → wallet
// debit (pending tx) → identity lookup → complete, or fail + refund.
// Provider chain: MZ Telecoms /nin/ first (skipped when its float clearly
// can't cover the price), then ninslip.com PDF slip generation (same
// account/token as slip.com.ng; returns a printable NIMC-style PDF), then
// slip.com.ng data-only verification. MZ's /nin/ currently returns HTTP
// 500s (probed live), so without a working provider every purchase safely
// fails with a full refund — no customer can lose money on this service.
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { getUserFromRequest, debitWallet, completeTransaction, failAndRefund } from "@/lib/wallet-server";
import { getVtuServices, getPlatform } from "@/lib/settings";
import { mzConfig, mzBalance, mzVerifyNinSlip, type MzNinSlipOutcome } from "@/lib/mztelecoms";
import { slipConfig, slipVerifyNin } from "@/lib/slip";
import { ninslipConfig, ninslipGenerateSlip } from "@/lib/ninslip";
import { ninSlipOption, type NinSlipType, type NinVerifyMethod } from "@/lib/id-slip";
import { effectiveSlipPrice } from "@/lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const newRef = (cat: string) =>
  `PLUG-${cat.toUpperCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // By-phone verification is disabled (owner decision, 2026-12-26): the
  // provider charges its 180 NGN phone lookup fee even when no record is
  // found, so failed phone attempts burn owner float while the customer
  // is refunded. Reject "pnv" up front; only By-NIN purchases proceed.
  if (body.method === "pnv") {
    return NextResponse.json({ error: "Verification by phone number is currently unavailable. Please use the 11-digit NIN." }, { status: 400 });
  }
  const method: NinVerifyMethod = body.method === "nin" ? "nin" : "" as NinVerifyMethod;
  const slipType = String(body.slipType || "") as NinSlipType;
  const option = ninSlipOption(slipType);
  const idNumber = String(body.idNumber || "").replace(/\D/g, "");

  if (body.consent !== true) {
    return NextResponse.json(
      { error: "Please acknowledge that you have gotten consent from the data subject to use their data for verification purposes on our platform." },
      { status: 400 }
    );
  }
  if (!method) return NextResponse.json({ error: "Select a verification method — By NIN or By Phone Number." }, { status: 400 });
  if (!option) return NextResponse.json({ error: "Select a slip type." }, { status: 400 });
  if (method === "nin" && !/^\d{11}$/.test(idNumber)) {
    return NextResponse.json({ error: "Enter a valid 11-digit NIN." }, { status: 400 });
  }
  if (method === "pnv" && !/^0[789][01]\d{8}$/.test(idNumber)) {
    return NextResponse.json({ error: "Enter a valid phone number linked to the NIN." }, { status: 400 });
  }

  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "You must be logged in to make a purchase" }, { status: 401 });
  if (!mzConfig().live && !slipConfig().live && !ninslipConfig().live) {
    return NextResponse.json({ error: "ID verification is not configured on the server yet." }, { status: 503 });
  }
  const platform = await getPlatform();
  if (platform.maintenanceMode) {
    return NextResponse.json({ error: platform.maintenanceMessage || "Maintenance in progress. Please try again shortly." }, { status: 503 });
  }
  const services = await getVtuServices();
  if (!services.enabled || !services.id_slip.enabled) {
    return NextResponse.json({ error: "ID verification is temporarily unavailable." }, { status: 403 });
  }

  const price = await effectiveSlipPrice(slipType);
  const maxTx = Number(process.env.MAX_TX_AMOUNT_NGN || 500000);
  if (price > maxTx) return NextResponse.json({ error: `Maximum transaction is ₦${maxTx.toLocaleString()}` }, { status: 400 });

  const reference = newRef("ninslip");
  const last4 = idNumber.slice(-4);
  const methodLabel = method === "nin" ? "NIN" : "Phone";
  const description = `NIN ${option.label} via ${methodLabel} — •••${last4}`.slice(0, 180);

  // ---- Wallet debit (atomic; creates the pending transaction) -------------
  const debit = await debitWallet({
    userId: user.id,
    amount: price,
    reference,
    category: "nin-slip",
    description,
    recipient: `•••${last4}`,
    serviceId: "nin-slip",
    variationCode: slipType,
    meta: { method, slipType },
  });
  if (!debit.ok) {
    const insufficient = /insufficient|balance/i.test(debit.error || "");
    return NextResponse.json(
      { error: insufficient ? `Insufficient wallet balance — fund your wallet and try again (${option.label} is ₦${price.toLocaleString()})` : `Wallet debit failed: ${debit.error}`, reference },
      { status: insufficient ? 402 : 400 }
    );
  }

  try {
    // Provider chain: MZ first (its float pre-check avoids a doomed call),
    // then ninslip.com PDF generation (printable NIMC-style slip), then
    // slip.com.ng data-only fallback — each only when configured.
    let outcome: MzNinSlipOutcome | null = null;
    let providerUsed = "";
    let lastMessage = "NIN verification is temporarily unavailable right now.";
    let mzLowBalance = false;
    // Per-provider failure reasons, stored on the transaction so the owner
    // can see which provider failed and why (the customer only ever sees
    // the final generic message + refunded notice).
    let mzMessage = "";
    let ninslipMessage = "";
    let slipMessage = "";

    if (mzConfig().live) {
      const bal = await mzBalance();
      if (bal !== null && bal < price) {
        mzLowBalance = true;
        mzMessage = "MZ float below sell price — skipped";
      } else {
        const o = await mzVerifyNinSlip({ idNumber, method, slipMzValue: option.mzValue });
        if (o.status === "completed") { outcome = o; providerUsed = "mz"; }
        else { lastMessage = o.message; mzMessage = o.message; }
      }
    }

    if (!outcome && ninslipConfig().live) {
      const o = await ninslipGenerateSlip({ idNumber, method, slipValue: slipType });
      if (o.status === "completed") { outcome = o; providerUsed = "ninslip"; }
      else { lastMessage = o.message; ninslipMessage = o.message; }
    }

    if (!outcome && slipConfig().live) {
      const o = await slipVerifyNin({ idNumber, method });
      if (o.status === "completed") { outcome = o; providerUsed = "slip"; }
      else { lastMessage = o.message; slipMessage = o.message; }
    }

    if (!outcome) {
      await failAndRefund({
        reference,
        description: `${description} — failed, refunded`,
        providerStatus: mzLowBalance && !slipConfig().live ? "mz_low_balance" : "failed",
        providerResponse: { message: lastMessage, mzLowBalance, mzLive: mzConfig().live, slipLive: slipConfig().live, ninslipLive: ninslipConfig().live, mzMessage: mzMessage || null, ninslipMessage: ninslipMessage || null, slipMessage: slipMessage || null },
      });
      return NextResponse.json(
        { error: `${lastMessage} Your payment was refunded.`, reference },
        { status: 422 }
      );
    }

    // Archive the generated PDF in private storage so the customer can
    // re-download/reprint it later from the Reprint page, instead of
    // paying the provider to generate it again. Archival failure never
    // fails the purchase — the PDF is still returned in this response.
    let slipPath: string | null = null;
    if (outcome.pdfBase64) {
      try {
        const admin = supabaseAdmin();
        if (admin) {
          const path = `${reference}.pdf`;
          const { error } = await admin.storage.from("nin-slips").upload(path, Buffer.from(outcome.pdfBase64, "base64"), {
            contentType: "application/pdf",
            upsert: false,
          });
          if (!error) slipPath = path;
        }
      } catch {
        slipPath = null;
      }
    }
    // Hash of the lookup NIN (never the NIN itself) so the public Reprint
    // page can verify "reference + NIN" without storing the NIN.
    const lookupHash = createHash("sha256").update(`${reference}:${idNumber}`).digest("hex");

    const providerResponse = {
      provider: providerUsed,
      transId: outcome.transId || null,
      slip: outcome.slip || null,
      slipUrl: outcome.slipUrl || null,
      // PDF slips are returned to the customer in this response only and are
      // deliberately NOT stored in the transaction record.
      pdfFileName: outcome.pdfFileName || null,
      hasPdf: !!outcome.pdfBase64,
      slipPath,
      lookupHash,
      slipType,
      slipLabel: option.label,
      record: outcome.record || null,
      message: outcome.message,
    };
    await completeTransaction({
      reference,
      status: "completed",
      description,
      token: undefined,
      providerStatus: "completed",
      providerResponse,
    });
    return NextResponse.json({
      ok: true,
      status: "completed",
      reference,
      amount: price,
      slipType,
      slipLabel: option.label,
      method,
      provider: providerUsed,
      message: outcome.message,
      transId: outcome.transId || null,
      slipUrl: outcome.slipUrl || null,
      pdfBase64: outcome.pdfBase64 || null,
      pdfFileName: outcome.pdfFileName || null,
      record: outcome.record || null,
    });
  } catch (e) {
    // Unexpected error after debit → refund so money is never lost.
    await failAndRefund({
      reference,
      description: `${description} — error, refunded`,
      providerStatus: "error",
      providerResponse: { error: String(e) },
    }).catch(() => {});
    return NextResponse.json({ error: "NIN verification failed. Your payment was refunded.", reference }, { status: 502 });
  }
}
