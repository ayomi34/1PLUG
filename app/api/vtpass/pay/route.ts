// POST /api/vtpass/pay
// Unified purchase endpoint for airtime / data / cable / electricity / exam.
// (Path kept for dashboard compatibility; VTpass is retired and no longer
// used for pricing or vending.)
//
// Provider routing:
//   airtime / data               -> SMEPlug only
//   cable / electricity / exam   -> MZ Telecoms only
// A clean provider failure becomes a failed outcome (+ wallet refund); a
// timeout is treated as unknown delivery and also refunded — never
// double-vended on another supplier.
//
// Live-only: a purchase requires configured providers for the category and
// a logged-in Supabase user (the wallet is always the Supabase ledger).

import { NextResponse, after } from "next/server";
import {
  mzConfig, mzVendBill, mzVendCable, mzVendExam,
  mzBalance, mzWarnIfLowBalance, MZ_BILL_PROVIDERS,
} from "@/lib/mztelecoms";
import { mzMatchCablePlan } from "@/lib/mz-plans";
import { enqueueMzTopup, processMzTopups } from "@/lib/mz-topup";
import {
  smeplugConfig, smeplugBalance, smeVendAirtime, smeVendData, smeMatchDataPlan, smeGetDataPlanById,
} from "@/lib/smeplug";
import { effectiveMarkupPercent, applyMarkupTo } from "@/lib/pricing";
import { EXAM_SELL_PRICE_OVERRIDES, fallbackPlansForService } from "@/lib/catalog";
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
  let smePlan: { planId: number; cost: number; name: string } | undefined;
  if (category === "data") {
    // SMEPlug is the only data supplier: `sme-<planId>` codes come from the
    // variations endpoint; the plan cost is re-fetched here (never trusted
    // from the client) and marked up by the regulated percentage.
    const pct = await effectiveMarkupPercent();
    if (variation_code?.startsWith("sme-")) {
      const planId = Number(variation_code.slice(4));
      const plan = planId ? await smeGetDataPlanById(serviceID, planId) : null;
      if (!plan) return NextResponse.json({ error: "Unknown plan — please refresh plans and try again" }, { status: 400 });
      smePlan = plan;
      chargedAmount = applyMarkupTo(plan.cost, pct);
      resolvedPlanName = plan.name;
    } else {
      // Legacy/other codes: match an SMEPlug WALLET plan by catalogue name.
      const fbName = fallbackPlansForService(serviceID).find((pl) => pl.code === variation_code)?.name;
      const match = fbName ? await smeMatchDataPlan(serviceID, fbName) : null;
      if (!match) return NextResponse.json({ error: "Unknown plan — please refresh plans and try again" }, { status: 400 });
      smePlan = match;
      chargedAmount = applyMarkupTo(match.cost, pct);
      resolvedPlanName = match.name;
    }
  } else if (category === "cable" || category === "exam") {
    // MZ-supplied categories are priced from the built-in catalogue +
    // regulated markup (exam sell-price overrides still act as a floor).
    const fb = fallbackPlansForService(serviceID).find((pl) => pl.code === variation_code);
    if (fb) {
      const marked = applyMarkupTo(fb.amount, await effectiveMarkupPercent());
      const override = variation_code ? EXAM_SELL_PRICE_OVERRIDES[variation_code] : undefined;
      chargedAmount = override ? Math.max(override, marked) : marked;
      resolvedPlanName = fb.name;
    } else if (category === "exam" || !chargedAmount) {
      // Exam PINs have fixed catalogue prices: an unmatched variation
      // code must NEVER fall through with the client-supplied amount
      // (that would debit e.g. ₦50 for a ₦5,000 WAEC PIN). Cable is
      // additionally guarded pre-debit by mzMatchCablePlan below.
      return NextResponse.json({ error: "Unknown plan — please refresh plans and try again" }, { status: 400 });
    }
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
  const smeRouted = category === "airtime" || category === "data";
  if (smeRouted ? !smeplugConfig().live : !mzConfig().live)
    return NextResponse.json({ error: smeRouted ? "SMEPlug is not configured on the server" : "MZ Telecoms is not configured on the server" }, { status: 503 });
  const user = await getUserFromRequest(req);
  if (!user || !supabaseAdmin())
    return NextResponse.json({ error: "You must be logged in to make a purchase" }, { status: 401 });

  // ---- Admin-controlled availability (maintenance + service toggles) ------
  if (platform.maintenanceMode)
    return NextResponse.json({ error: platform.maintenanceMessage || "Maintenance in progress. Please try again shortly." }, { status: 503 });
  const services = await getVtuServices();
  const blocked = serviceBlockReason(services, category, serviceID);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
  if (smeRouted && !services.providers.smeplug)
    return NextResponse.json({ error: "This service is temporarily unavailable — please try again shortly" }, { status: 503 });
  if (!smeRouted && !services.providers.mz)
    return NextResponse.json({ error: "This service is temporarily unavailable — please try again shortly" }, { status: 503 });
  if (category === "electricity" && !MZ_BILL_PROVIDERS[serviceID])
    return NextResponse.json({ error: "Electricity for this disco is temporarily unavailable" }, { status: 503 });
  if (category === "cable" && !mzMatchCablePlan(serviceID, resolvedPlanName))
    return NextResponse.json({ error: "Unknown plan — please refresh plans and try again" }, { status: 400 });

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
    // Provider routing (VTpass retired):
    //   airtime / data                 -> SMEPlug only
    //   cable / electricity / exam     -> MZ Telecoms only
    // Clean provider failure falls through to a failed outcome (+ refund);
    // a timeout is unknown delivery, so it throws to the outer catch
    // (refund) instead of risking a double delivery elsewhere.
    let outcome: any = null;
    let attemptFailure: { message: string; providerStatus: string; raw: any } | undefined;
    if (category === "airtime" || category === "data") {
      try {
        if (category === "airtime") {
          const bal = await smeplugBalance();
          if (bal !== null && bal < chargedAmount) {
            attemptFailure = { message: `SMEPlug balance ₦${bal} below ₦${chargedAmount}`, providerStatus: "low_balance", raw: { balance: bal } };
          } else {
            outcome = await smeVendAirtime({ phone, network: serviceID, amount: chargedAmount, customerReference: reference });
          }
        } else if (!smePlan) {
          attemptFailure = { message: "No SMEPlug data plan resolved", providerStatus: "no_plan", raw: { planName: resolvedPlanName } };
        } else {
          const bal = await smeplugBalance();
          if (bal !== null && bal < smePlan.cost) {
            attemptFailure = { message: `SMEPlug balance ₦${bal} below plan cost ₦${smePlan.cost}`, providerStatus: "low_balance", raw: { balance: bal } };
          } else {
            outcome = await smeVendData({ phone, network: serviceID, planId: smePlan.planId, customerReference: reference });
          }
        }
        if (outcome?.status === "completed") {
          const smeCharged = Number(outcome.chargedAmount);
          if (Number.isFinite(smeCharged) && smeCharged > chargedAmount)
            console.error(`[smeplug] LOSS RISK ${category}: SMEPlug charged ₦${smeCharged} but customer paid ₦${chargedAmount} (ref ${reference})`);
        }
        if (outcome && outcome.status !== "completed") {
          attemptFailure = { message: outcome.message || "SMEPlug purchase failed", providerStatus: outcome.providerStatus || "", raw: outcome.raw };
          outcome = null;
        }
      } catch (e: any) {
        if (e?.name === "TimeoutError" || e?.name === "AbortError") throw e;
        console.warn(`[smeplug] ${category} via SMEPlug failed (${e?.message || e})`);
        attemptFailure = { message: String(e?.message || e), providerStatus: "error", raw: { error: String(e) } };
        outcome = null;
      }
    } else {
      await mzWarnIfLowBalance();
      const mzPlanId = category === "cable" ? mzMatchCablePlan(serviceID, resolvedPlanName) : undefined;
      const mzBillProvider = category === "electricity" ? MZ_BILL_PROVIDERS[serviceID] : undefined;
      const mzApplicable = category === "exam" || !!mzPlanId || !!mzBillProvider;
      if (!mzApplicable) {
        attemptFailure = { message: "No MZ plan for this selection", providerStatus: "no_plan", raw: { planName: resolvedPlanName } };
      } else {
        const bal = await mzBalance();
        if (bal !== null && bal < chargedAmount) {
          attemptFailure = { message: `MZ balance ₦${bal} below ₦${chargedAmount}`, providerStatus: "low_balance", raw: { balance: bal } };
        } else {
          try {
            if (category === "electricity")
              outcome = await mzVendBill({ meter: billersCode as string, provider: mzBillProvider as string, type: meterType as string, amount: chargedAmount });
            else if (category === "cable")
              outcome = await mzVendCable({ cable: serviceID, plan: mzPlanId as string, iuc: billersCode as string });
            else
              outcome = await mzVendExam({ exam: serviceID, quantity: 1 });
            if (outcome?.status === "completed") {
              const mzCharged = Number(outcome.raw?.amountCharged);
              if (Number.isFinite(mzCharged) && mzCharged > chargedAmount)
                console.error(`[mz] LOSS RISK ${category}: MZ charged ₦${mzCharged} but customer paid ₦${chargedAmount} (ref ${reference})`);
              // Purchase-based replenishment: queue ONLY MZ's exact charge.
              const mzCost = Number.isFinite(mzCharged) && mzCharged > 0 ? mzCharged : chargedAmount;
              const queued = await enqueueMzTopup({ reference, userId: user.id, amountNaira: mzCost }).catch(() => false);
              if (queued) after(async () => { await processMzTopups().catch(() => {}); });
            }
            if (outcome?.status !== "completed") {
              attemptFailure = { message: outcome?.message || "MZ purchase failed", providerStatus: outcome?.providerStatus || "", raw: outcome?.raw };
              outcome = null;
            }
          } catch (e: any) {
            if (e?.name === "TimeoutError" || e?.name === "AbortError") throw e;
            console.warn(`[mz] ${category} via MZ failed (${e?.message || e})`);
            attemptFailure = { message: String(e?.message || e), providerStatus: "error", raw: { error: String(e) } };
            outcome = null;
          }
        }
      }
    }
    if (!outcome) {
      outcome = {
        status: "failed",
        providerStatus: "unavailable",
        providerCode: "PROVIDER_OFF",
        message: "This service is temporarily unavailable — please try again shortly",
        raw: { attemptFailed: attemptFailure },
      };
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
