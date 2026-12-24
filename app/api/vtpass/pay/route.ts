// POST /api/vtpass/pay
// Unified purchase endpoint for airtime / data / cable / electricity / exam.
//
// Flow mirrors the source project (transactions/services/*):
//   validate → resolve server-side price → debit wallet → call VTPass
//   POST /pay → mark completed, or fail + refund wallet.
//
// Live-only: a purchase requires a logged-in Supabase user (the wallet is
// always the Supabase ledger) and configured VTPass keys. Unauthenticated
// requests get 401 and an unconfigured server gets 503 — nothing is ever
// vended without a real wallet debit.

import { NextResponse, after } from "next/server";
import { vtpassPay, vtpassConfig, resolvePlanPrice, vtpassGetVariations, vtpassVerifyMerchant } from "@/lib/vtpass";
import {
  mzConfig, mzVendAirtime, mzVendBill, mzVendData, mzVendCable,
  mzBalance, mzWarnIfLowBalance, MZ_BILL_PROVIDERS,
} from "@/lib/mztelecoms";
import { mzMatchDataPlan, mzMatchCablePlan, mzResolveMzDataCode } from "@/lib/mz-plans";
import { enqueueMzTopup, processMzTopups } from "@/lib/mz-topup";
import {
  smeplugConfig, smeplugBalance, smeVendAirtime, smeVendData, smeMatchDataPlan,
} from "@/lib/smeplug";
import { getUserFromRequest, debitWallet, completeTransaction, failAndRefund } from "@/lib/wallet-server";
import { getVtuServices, getPlatform, serviceBlockReason } from "@/lib/settings";
import { verifyTransactionPin } from "@/lib/pin";
import { waHost as waHostFromRequest, verifyAssertion } from "@/lib/webauthn";
import { supabaseAdmin } from "@/lib/supabase";
import type { Category } from "@/lib/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CATEGORIES: Category[] = ["airtime", "data", "cable", "electricity", "exam"];
const newRef = (cat: string) =>
  `PLUG-${cat.toUpperCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const category = String(body.category || "") as Category;
  const serviceID = String(body.serviceID || "");
  const phone = String(body.phone || "").replace(/\s+/g, "");
  const variation_code = body.variation_code ? String(body.variation_code) : undefined;
  const billersCode = body.billersCode ? String(body.billersCode) : undefined;
  const meterType = body.meterType === "postpaid" ? "postpaid" : body.meterType === "prepaid" ? "prepaid" : undefined;
  const description = String(body.description || "").slice(0, 180) || "VTU purchase";

  if (!CATEGORIES.includes(category)) return NextResponse.json({ error: "Invalid category" }, { status: 400 });
  if (!serviceID) return NextResponse.json({ error: "serviceID is required" }, { status: 400 });
  if (!/^(?:\+234|234|0)[789][01]\d{8}$/.test(phone) && phone.replace(/\D/g, "").length < 10)
    return NextResponse.json({ error: "Enter a valid Nigerian phone number" }, { status: 400 });
  if (category === "electricity" && !meterType) return NextResponse.json({ error: "meterType (prepaid/postpaid) is required" }, { status: 400 });
  if (category === "exam" && serviceID === "jamb" && !billersCode)
    return NextResponse.json({ error: "JAMB Profile Code is required" }, { status: 400 });
  if ((category === "cable" || category === "electricity") && !billersCode)
    return NextResponse.json({ error: "Reference number (IUC / meter number) is required" }, { status: 400 });

  // ---- Resolve the price server-side (never trust the client's amount
  // for fixed-price plans) -------------------------------------------------
  let chargedAmount = Number(body.amount || 0);
  let resolvedPlanName: string | undefined;
  let mzDirect: { mzId: string; vtCode?: string } | undefined;
  if (category === "data" && variation_code?.startsWith("mz-")) {
    // MZ catalogue plan selected on the website: resolve price + MZ plan ID
    // server-side from the same display list the variations endpoint serves.
    const vtVars = (await vtpassGetVariations(serviceID)).variations;
    const resolved = mzResolveMzDataCode(serviceID, variation_code, vtVars);
    if (!resolved) return NextResponse.json({ error: "Unknown plan — please refresh plans and try again" }, { status: 400 });
    chargedAmount = resolved.amount;
    resolvedPlanName = resolved.name;
    mzDirect = { mzId: resolved.mzId, vtCode: resolved.vtCode };
  } else if (category === "data" || category === "cable" || category === "exam") {
    const plan = await resolvePlanPrice(serviceID, variation_code);
    if (plan) { chargedAmount = plan.amount; resolvedPlanName = plan.name; }
    else if (!chargedAmount)
      return NextResponse.json({ error: "Unknown plan — please refresh plans and try again" }, { status: 400 });
  }

  const platform = await getPlatform();
  const maxTx = platform.maxPurchaseNgn > 0 ? platform.maxPurchaseNgn : Number(process.env.MAX_TX_AMOUNT_NGN || 500000);
  const minTx = Math.max(50, platform.minPurchaseNgn || 50);
  if (!chargedAmount || chargedAmount < minTx)
    return NextResponse.json({ error: `Minimum purchase is ₦${minTx.toLocaleString()}` }, { status: 400 });
  if (chargedAmount > maxTx)
    return NextResponse.json({ error: `Maximum transaction is ₦${maxTx.toLocaleString()}` }, { status: 400 });

  const reference =
    typeof body.reference === "string" && /^[A-Za-z0-9-_]{6,64}$/.test(body.reference)
      ? body.reference
      : newRef(category);

  // ---- Live guards: configured provider + logged-in wallet owner ----------
  // Checked BEFORE any debit so an unconfigured deployment can never touch
  // a customer's balance.
  if (!vtpassConfig().live)
    return NextResponse.json({ error: "VTPass is not configured on the server (VTPASS_API_KEY / VTPASS_SECRET_KEY)" }, { status: 503 });
  const user = await getUserFromRequest(req);
  if (!user || !supabaseAdmin())
    return NextResponse.json({ error: "You must be logged in to make a purchase" }, { status: 401 });

  // ---- Admin-controlled availability (maintenance + service toggles) ------
  if (platform.maintenanceMode)
    return NextResponse.json({ error: platform.maintenanceMessage || "Maintenance in progress. Please try again shortly." }, { status: 503 });
  const services = await getVtuServices();
  const blocked = serviceBlockReason(services, category, serviceID);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });

  // ---- Transaction authorization: biometric assertion OR transaction PIN ---
  // (user's choice per purchase; PIN pad offers biometrics when enabled)
  if (body.webauthn?.credential) {
    try {
      await verifyAssertion({
        credentialJSON: body.webauthn.credential,
        purpose: "tx",
        host: waHostFromRequest(req),
        expectedUserId: user.id,
      });
    } catch (e: any) {
      return NextResponse.json(
        { error: e?.message || "Biometric verification failed. Please try again.", code: "BIOMETRIC_FAILED" },
        { status: 401 }
      );
    }
  } else {
    const pinCheck = await verifyTransactionPin(user.id, String(body.pin || ""));
    if (!pinCheck.ok)
      return NextResponse.json({ error: pinCheck.error, code: pinCheck.code }, { status: pinCheck.status });
  }

  // ---- JAMB: re-verify the Profile Code before any debit -------------------
  // VTPass requires merchant-verify (serviceID=jamb, type=variation_code)
  // before JAMB e-PIN payment. Re-verifying here stops a PIN being bought
  // for an unverified or wrong Profile Code even via a direct API call.
  if (category === "exam" && serviceID === "jamb") {
    try {
      const v = await vtpassVerifyMerchant(serviceID, billersCode as string, variation_code);
      if (!v.ok)
        return NextResponse.json({ error: "JAMB Profile Code could not be verified — check the code and try again" }, { status: 422 });
    } catch {
      return NextResponse.json({ error: "Could not verify the JAMB Profile Code right now — please try again shortly" }, { status: 503 });
    }
  }

  // ---- Wallet debit (atomic; creates the pending transaction) -------------
  const debit = await debitWallet({
    userId: user.id,
    amount: chargedAmount,
    reference,
    category,
    description,
    recipient: phone,
    serviceId: serviceID,
    variationCode: variation_code || (category === "electricity" ? meterType : undefined),
    meta: { billersCode: billersCode || null, meterType: meterType || null },
  });
  if (!debit.ok) {
    const insufficient = /insufficient|balance/i.test(debit.error || "");
    return NextResponse.json(
      { error: insufficient ? "Insufficient wallet balance — fund your wallet and try again" : `Wallet debit failed: ${debit.error}` },
      { status: insufficient ? 402 : 400 }
    );
  }

  // ---- Vend ----------------------------------------------------------------
  try {
    // Provider routing: MZ Telecoms is primary where it works (airtime +
    // electricity for mapped discos; data/cable for mapped MZ plan IDs),
    // with automatic VTpass fallback when MZ is unconfigured, under-funded,
    // or returns a failure. A timeout is the one exception: the MZ result
    // is then unknown, so we refund instead of risking a double delivery.
    let outcome: any = null;
    let mzFailure: { message: string; providerStatus: string; raw: any } | undefined;
    let smeFailure: { message: string; providerStatus: string; raw: any } | undefined;
    if (services.providers.mz && mzConfig().live) {
      await mzWarnIfLowBalance();
      const mzPlanId =
        category === "data" ? (mzDirect?.mzId ?? mzMatchDataPlan(serviceID, resolvedPlanName))
        : category === "cable" ? mzMatchCablePlan(serviceID, resolvedPlanName)
        : undefined;
      const mzBillProvider = category === "electricity" ? MZ_BILL_PROVIDERS[serviceID] : undefined;
      const mzApplicable = category === "airtime" || !!mzPlanId || !!mzBillProvider;
      if (mzApplicable) {
        const bal = await mzBalance();
        if (bal !== null && bal < chargedAmount) {
          console.warn(`[mz] skipping MZ for ${category}: balance ₦${bal} < ₦${chargedAmount} — using VTpass`);
        } else {
          try {
            if (category === "airtime")
              outcome = await mzVendAirtime({ phone, network: serviceID, amount: chargedAmount });
            else if (category === "electricity")
              outcome = await mzVendBill({ meter: billersCode as string, provider: mzBillProvider as string, type: meterType as string, amount: chargedAmount });
            else if (category === "data")
              outcome = await mzVendData({ network: serviceID.replace(/-data$/, ""), plan: mzPlanId as string, mobile: phone });
            else if (category === "cable")
              outcome = await mzVendCable({ cable: serviceID, plan: mzPlanId as string, iuc: billersCode as string });
            if (outcome?.status === "completed") {
              const mzCharged = Number(outcome.raw?.amountCharged);
              if (Number.isFinite(mzCharged) && mzCharged > chargedAmount)
                console.error(`[mz] LOSS RISK ${category}: MZ charged ₦${mzCharged} but customer paid ₦${chargedAmount} (ref ${reference})`);
              // Purchase-based replenishment: queue ONLY MZ's exact charge
              // (not the customer's whole wallet/funding amount). The cron
              // batches these and transfers Paystack -> MZ reserved account.
              const mzCost = Number.isFinite(mzCharged) && mzCharged > 0 ? mzCharged : chargedAmount;
              const queued = await enqueueMzTopup({ reference, userId: user.id, amountNaira: mzCost }).catch(() => false);
              // No ₦1,000 volume wait: attempt the replenishment transfer
              // right after the customer response; cron remains backstop.
              if (queued) after(async () => { await processMzTopups().catch(() => {}); });
            }
            if (outcome?.status !== "completed") {
              mzFailure = { message: outcome?.message || "MZ purchase failed", providerStatus: outcome?.providerStatus || "", raw: outcome?.raw };
              console.warn(`[mz] ${category} via MZ failed (${mzFailure.message}) — falling back to VTpass`);
              outcome = null;
            }
          } catch (e: any) {
            if (e?.name === "TimeoutError" || e?.name === "AbortError") throw e;
            console.warn(`[mz] ${category} via MZ errored (${e?.message || e}) — falling back to VTpass`);
            mzFailure = { message: String(e?.message || e), providerStatus: "error", raw: { error: String(e) } };
            outcome = null;
          }
        }
      }
    }
    // SMEPlug is the SECOND supplier (airtime + data only) between MZ and
    // VTpass. Same rules as MZ: clean failure → fall through to VTpass;
    // timeout → unknown delivery, refund via the outer catch instead of
    // risking a double delivery on the next supplier.
    if (!outcome && services.providers.smeplug && smeplugConfig().live && (category === "airtime" || category === "data")) {
      try {
        if (category === "airtime") {
          const bal = await smeplugBalance();
          if (bal !== null && bal < chargedAmount) {
            console.warn(`[smeplug] skipping SMEPlug for airtime: balance ₦${bal} < ₦${chargedAmount} — using VTpass`);
            smeFailure = { message: `SMEPlug balance ₦${bal} below ₦${chargedAmount}`, providerStatus: "low_balance", raw: { balance: bal } };
          } else {
            outcome = await smeVendAirtime({ phone, network: serviceID, amount: chargedAmount, customerReference: reference });
          }
        } else {
          const match = await smeMatchDataPlan(serviceID, resolvedPlanName);
          if (!match) {
            console.warn(`[smeplug] no WALLET data plan matching "${resolvedPlanName}" (${serviceID}) — using VTpass`);
            smeFailure = { message: "No matching SMEPlug data plan", providerStatus: "no_plan", raw: { planName: resolvedPlanName } };
          } else if (match.cost > chargedAmount) {
            console.warn(`[smeplug] plan ${match.planId} costs ₦${match.cost} > customer price ₦${chargedAmount} — using VTpass`);
            smeFailure = { message: "SMEPlug plan cost above selling price", providerStatus: "cost_above_price", raw: { planId: match.planId, cost: match.cost } };
          } else {
            outcome = await smeVendData({ phone, network: serviceID, planId: match.planId, customerReference: reference });
          }
        }
        if (outcome?.status === "completed") {
          const smeCharged = Number(outcome.chargedAmount);
          if (Number.isFinite(smeCharged) && smeCharged > chargedAmount)
            console.error(`[smeplug] LOSS RISK ${category}: SMEPlug charged ₦${smeCharged} but customer paid ₦${chargedAmount} (ref ${reference})`);
        }
        if (outcome && outcome.status !== "completed") {
          smeFailure = { message: outcome.message || "SMEPlug purchase failed", providerStatus: outcome.providerStatus || "", raw: outcome.raw };
          console.warn(`[smeplug] ${category} via SMEPlug failed (${smeFailure.message}) — falling back to VTpass`);
          outcome = null;
        }
      } catch (e: any) {
        if (e?.name === "TimeoutError" || e?.name === "AbortError") throw e;
        console.warn(`[smeplug] ${category} via SMEPlug errored (${e?.message || e}) — falling back to VTpass`);
        smeFailure = { message: String(e?.message || e), providerStatus: "error", raw: { error: String(e) } };
        outcome = null;
      }
    }
    if (!outcome && mzDirect && !mzDirect.vtCode) {
      // MZ-only plan with no VTpass equivalent, and MZ could not fulfil it.
      outcome = {
        status: "failed",
        providerStatus: "unavailable",
        providerCode: "MZ_ONLY",
        message: "This data plan is temporarily unavailable — please try again shortly",
        raw: { mzId: mzDirect.mzId, mzAttemptFailed: mzFailure, smeAttemptFailed: smeFailure },
      };
    }
    if (!outcome && !services.providers.vtpass) {
      outcome = {
        status: "failed",
        providerStatus: "unavailable",
        providerCode: "PROVIDER_OFF",
        message: "This service is temporarily unavailable — please try again shortly",
        raw: { mzAttemptFailed: mzFailure, smeAttemptFailed: smeFailure },
      };
    }
    if (!outcome) {
      outcome = await vtpassPay({
        category,
        serviceID,
        phone,
        amount: chargedAmount,
        request_id: reference,
        variation_code: mzDirect?.vtCode ?? variation_code,
        billersCode,
        meterType,
      });
      if (mzFailure || smeFailure) outcome.raw = { vtpass: outcome.raw, mzAttemptFailed: mzFailure, smeAttemptFailed: smeFailure };
    }

    if (outcome.status === "failed") {
      await failAndRefund({
        reference,
        description: `${description} — failed, refunded`,
        providerStatus: outcome.providerStatus,
        providerResponse: outcome.raw,
      });
    } else {
      await completeTransaction({
        reference,
        status: outcome.status,
        description,
        token: outcome.token || outcome.pin,
        providerStatus: outcome.providerStatus,
        providerResponse: outcome.raw,
      });
    }

    return NextResponse.json({
      ok: outcome.status !== "failed",
      status: outcome.status,
      reference,
      chargedAmount,
      message: outcome.message,
      token: outcome.token,
      pin: outcome.pin,
      serial: outcome.serial,
      providerCode: outcome.providerCode,
      providerStatus: outcome.providerStatus,
    });
  } catch (e) {
    // Unexpected vending error after debit → refund so money is never lost.
    await failAndRefund({
      reference,
      description: `${description} — error, refunded`,
      providerStatus: "error",
      providerResponse: { error: String(e) },
    }).catch(() => {});
    return NextResponse.json({ error: "Provider request failed. " + String(e), reference }, { status: 502 });
  }
}
