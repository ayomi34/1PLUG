// GET  /api/admin/transactions/[reference]        — full detail + related rows
// POST /api/admin/transactions/[reference] {action}
//   "verify" | "recheck" — ask VTpass for the authoritative status. Pending
//        rows are completed/refunded to match; terminal rows are reported
//        (with mismatch warnings) but never mutated.
//   "retry"  — failed purchases only. The original failure was already
//        refunded, so a retry is a NEW charge: debit wallet under a fresh
//        reference (<ref>-R<n>), re-vend MZ-first/VTpass-fallback honouring
//        the service toggles, then complete or refund exactly like a
//        customer purchase. Super Admin / Admin only.
//   "refund" — pending → fail + refund. Completed → wallet credit under
//        ADM-REFUND-<ref> (idempotent; the completed record stays intact).
//        Super Admin / Admin only.
import { NextResponse, after } from "next/server";
import { requireAdmin, requireRole } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { vtpassRequery, vtpassPay, resolvePlanPrice } from "@/lib/vtpass";
import { mzConfig, mzBalance, mzVendAirtime, mzVendBill, mzVendData, mzVendCable, MZ_BILL_PROVIDERS, type MzOutcome } from "@/lib/mztelecoms";
import { mzMatchDataPlan, mzMatchCablePlan } from "@/lib/mz-plans";
import { smeplugConfig, smeplugBalance, smeVendAirtime, smeVendData, smeMatchDataPlan } from "@/lib/smeplug";
import { completeTransaction, creditWallet, debitWallet, failAndRefund } from "@/lib/wallet-server";
import { getVtuServices, getPlatform, serviceBlockReason, writeAudit } from "@/lib/settings";
import { enqueueMzTopup, processMzTopups } from "@/lib/mz-topup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ reference: string }> }) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { reference } = await ctx.params;

  const { data: tx } = await admin.from("wallet_transactions").select("*").eq("reference", reference).maybeSingle();
  if (!tx) return NextResponse.json({ error: "Transaction not found" }, { status: 404 });

  let email = "";
  let balance: number | null = null;
  const { data: prof } = await admin.from("profiles").select("email").eq("id", tx.user_id).maybeSingle();
  email = prof?.email || "";
  const { data: wallet } = await admin.from("wallets").select("balance").eq("user_id", tx.user_id).maybeSingle();
  balance = wallet ? Number(wallet.balance) : null;

  const [{ data: retries }, { data: refundRow }] = await Promise.all([
    admin
      .from("wallet_transactions")
      .select("reference,status,amount,provider_status,created_at")
      .ilike("reference", `${reference}-R%`)
      .order("created_at", { ascending: true }),
    admin
      .from("wallet_transactions")
      .select("reference,status,amount,description,created_at")
      .eq("reference", `ADM-REFUND-${reference}`)
      .maybeSingle(),
  ]);

  return NextResponse.json({
    transaction: { ...tx, email, balance },
    related: { retries: retries || [], refund: refundRow || null },
  });
}

interface TxRow {
  reference: string;
  user_id: string;
  kind: string;
  category: string | null;
  amount: number;
  status: string;
  description: string | null;
  recipient: string | null;
  service_id: string | null;
  variation_code: string | null;
  meta: any;
}

async function vendRetry(tx: TxRow, newRef: string, byEmail: string): Promise<{ status: string; message?: string; providerStatus: string }> {
  const services = await getVtuServices();
  const category = tx.category || "";
  const serviceID = tx.service_id || "";
  const amount = Number(tx.amount);
  const meta = tx.meta && typeof tx.meta === "object" ? tx.meta : {};
  const billersCode = meta.billersCode || null;
  const meterType = category === "electricity" ? tx.variation_code : meta.meterType || null;

  let outcome: MzOutcome | any = null;
  let mzFailure: { message: string; providerStatus: string; raw: any } | undefined;
  let smeFailure: { message: string; providerStatus: string; raw: any } | undefined;
  let resolvedName: string | undefined;

  // MZ primary (where applicable), VTpass fallback — same routing as a
  // customer purchase, additionally honouring the provider toggles.
  if (services.providers.mz && mzConfig().live && category !== "exam") {
    let mzPlanId: string | undefined;
    if (category === "data" || category === "cable") {
      const plan = await resolvePlanPrice(serviceID, tx.variation_code || undefined);
      resolvedName = plan?.name;
    }
    mzPlanId =
      category === "data" ? mzMatchDataPlan(serviceID, resolvedName)
      : category === "cable" ? mzMatchCablePlan(serviceID, resolvedName)
      : undefined;
    const mzBillProvider = category === "electricity" ? MZ_BILL_PROVIDERS[serviceID] : undefined;
    const mzApplicable = category === "airtime" || !!mzPlanId || !!mzBillProvider;
    if (mzApplicable) {
      const bal = await mzBalance();
      if (bal !== null && bal < amount) {
        console.warn(`[admin-retry] skipping MZ for ${category}: balance ₦${bal} < ₦${amount} — using VTpass`);
      } else {
        try {
          if (category === "airtime")
            outcome = await mzVendAirtime({ phone: tx.recipient || "", network: serviceID, amount });
          else if (category === "electricity")
            outcome = await mzVendBill({ meter: billersCode || tx.recipient || "", provider: mzBillProvider as string, type: meterType as string, amount });
          else if (category === "data")
            outcome = await mzVendData({ network: serviceID.replace(/-data$/, ""), plan: mzPlanId as string, mobile: tx.recipient || "" });
          else if (category === "cable")
            outcome = await mzVendCable({ cable: serviceID, plan: mzPlanId as string, iuc: billersCode || tx.recipient || "" });
          if (outcome?.status === "completed") {
            const mzCharged = Number(outcome.raw?.amountCharged);
            const mzCost = Number.isFinite(mzCharged) && mzCharged > 0 ? mzCharged : amount;
            const queued = await enqueueMzTopup({ reference: newRef, userId: tx.user_id, amountNaira: mzCost }).catch(() => false);
            if (queued) after(async () => { await processMzTopups().catch(() => {}); });
          }
          if (outcome && outcome.status !== "completed") {
            mzFailure = { message: outcome?.message || "MZ purchase failed", providerStatus: outcome?.providerStatus || "", raw: outcome?.raw };
            outcome = null;
          }
        } catch (e: any) {
          if (e?.name === "TimeoutError" || e?.name === "AbortError") throw e;
          mzFailure = { message: String(e?.message || e), providerStatus: "error", raw: { error: String(e) } };
          outcome = null;
        }
      }
    }
  }

  // SMEPlug second supplier (airtime + data), same routing as purchases.
  if (!outcome && services.providers.smeplug && smeplugConfig().live && category !== "exam" && (category === "airtime" || category === "data")) {
    try {
      if (category === "airtime") {
        const bal = await smeplugBalance();
        if (bal !== null && bal < amount) {
          smeFailure = { message: `SMEPlug balance ₦${bal} below ₦${amount}`, providerStatus: "low_balance", raw: { balance: bal } };
        } else {
          outcome = await smeVendAirtime({ phone: tx.recipient || "", network: serviceID, amount, customerReference: newRef });
        }
      } else {
        if (!resolvedName) {
          const plan = await resolvePlanPrice(serviceID, tx.variation_code || undefined);
          resolvedName = plan?.name;
        }
        const match = await smeMatchDataPlan(serviceID, resolvedName);
        if (!match) {
          smeFailure = { message: "No matching SMEPlug data plan", providerStatus: "no_plan", raw: { planName: resolvedName } };
        } else if (match.cost > amount) {
          smeFailure = { message: "SMEPlug plan cost above selling price", providerStatus: "cost_above_price", raw: { planId: match.planId, cost: match.cost } };
        } else {
          outcome = await smeVendData({ phone: tx.recipient || "", network: serviceID, planId: match.planId, customerReference: newRef });
        }
      }
      if (outcome && outcome.status !== "completed") {
        smeFailure = { message: outcome.message || "SMEPlug purchase failed", providerStatus: outcome.providerStatus || "", raw: outcome.raw };
        outcome = null;
      }
    } catch (e: any) {
      if (e?.name === "TimeoutError" || e?.name === "AbortError") throw e;
      smeFailure = { message: String(e?.message || e), providerStatus: "error", raw: { error: String(e) } };
      outcome = null;
    }
  }

  if (!outcome && !services.providers.vtpass) {
    outcome = {
      status: "failed",
      providerStatus: "unavailable",
      providerCode: "PROVIDER_OFF",
      message: "VTpass is disabled in Settings — retry cancelled",
      raw: { by: byEmail },
    };
  }
  if (!outcome) {
    outcome = await vtpassPay({
      category: category as any,
      serviceID,
      phone: tx.recipient || "",
      amount,
      request_id: newRef,
      variation_code: tx.variation_code || undefined,
      billersCode: billersCode || undefined,
      meterType: meterType || undefined,
    });
    if (mzFailure || smeFailure) outcome.raw = { vtpass: outcome.raw, mzAttemptFailed: mzFailure, smeAttemptFailed: smeFailure };
  }
  return outcome;
}

export async function POST(req: Request, ctx: { params: Promise<{ reference: string }> }) {
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { reference } = await ctx.params;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const action = String(body.action || "") === "recheck" ? "verify" : String(body.action || "");

  const auth =
    action === "verify"
      ? await requireAdmin(req)
      : await requireRole(req, ["super_admin", "admin"]);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });

  const { data: tx } = await admin
    .from("wallet_transactions")
    .select("reference,user_id,kind,category,amount,status,description,recipient,service_id,variation_code,meta")
    .eq("reference", reference)
    .maybeSingle();
  if (!tx) return NextResponse.json({ error: "Transaction not found" }, { status: 404 });

  /* -------------------------------------------------------------- verify */
  if (action === "verify") {
    let r: Awaited<ReturnType<typeof vtpassRequery>>;
    try {
      r = await vtpassRequery(reference);
    } catch (e: any) {
      return NextResponse.json({ error: `VTpass requery failed: ${e?.message || e}` }, { status: 502 });
    }
    const desc = r.raw?.response_description || r.status;
    if (tx.status === "pending") {
      if (r.status === "completed") {
        await completeTransaction({ reference, status: "completed", description: "Admin recheck — delivered", providerStatus: "delivered", providerResponse: r.raw });
        await writeAudit(auth.email, auth.role, "tx.verify", reference, { outcome: "completed" });
        return NextResponse.json({ ok: true, outcome: "completed", providerStatus: r.status, providerResponse: r.raw, message: `Delivered — ${desc}` });
      }
      if (r.status === "failed") {
        await failAndRefund({ reference, description: "Admin recheck — failed, refunded", providerStatus: "failed", providerResponse: r.raw });
        await writeAudit(auth.email, auth.role, "tx.verify", reference, { outcome: "refunded" });
        return NextResponse.json({ ok: true, outcome: "refunded", providerStatus: r.status, providerResponse: r.raw, message: `Failed at provider — refunded. ${desc}` });
      }
      await writeAudit(auth.email, auth.role, "tx.verify", reference, { outcome: "still_pending" });
      return NextResponse.json({ ok: true, outcome: "still_pending", providerStatus: r.status, providerResponse: r.raw, message: `Still pending at provider. ${desc}` });
    }
    let mismatch: string | null = null;
    if (tx.status === "completed" && r.status === "failed") mismatch = "Provider reports FAILED but this record is completed — review manually";
    if (tx.status === "failed" && r.status === "completed") mismatch = "Provider reports DELIVERED but this record was failed/refunded — review manually before any retry";
    await writeAudit(auth.email, auth.role, "tx.verify", reference, { outcome: "reported", mismatch, providerStatus: r.status });
    return NextResponse.json({
      ok: true,
      outcome: "reported",
      providerStatus: r.status,
      providerResponse: r.raw,
      message: `Record is ${tx.status}. Provider: ${desc}`,
      mismatch,
    });
  }

  /* --------------------------------------------------------------- retry */
  if (action === "retry") {
    if (tx.kind !== "purchase") return NextResponse.json({ error: "Only purchases can be retried" }, { status: 422 });
    if (tx.status !== "failed") return NextResponse.json({ error: `Transaction is ${tx.status} — only failed purchases can be retried` }, { status: 422 });
    const platform = await getPlatform();
    if (platform.maintenanceMode) return NextResponse.json({ error: "Maintenance mode is on" }, { status: 422 });
    const services = await getVtuServices();
    const block = serviceBlockReason(services, tx.category || "", tx.service_id || "");
    if (block) return NextResponse.json({ error: block }, { status: 422 });

    const { count } = await admin
      .from("wallet_transactions")
      .select("reference", { count: "exact", head: true })
      .ilike("reference", `${reference}-R%`);
    const newRef = `${reference}-R${(count || 0) + 1}`;

    const debit = await debitWallet({
      userId: tx.user_id,
      amount: Number(tx.amount),
      reference: newRef,
      category: tx.category || "purchase",
      description: `Admin retry — ${tx.description || reference}`.slice(0, 180),
      recipient: tx.recipient || "",
      serviceId: tx.service_id || "",
      variationCode: tx.variation_code || undefined,
      meta: { ...(tx.meta && typeof tx.meta === "object" ? tx.meta : {}), retryOf: reference, retryBy: auth.email },
    });
    if (!debit.ok) {
      const insufficient = /insufficient|balance/i.test(debit.error || "");
      return NextResponse.json(
        { error: insufficient ? `Wallet balance too low to retry — ₦${Number(tx.amount).toLocaleString()} needed` : `Wallet debit failed: ${debit.error}` },
        { status: 422 }
      );
    }

    let outcome: any;
    try {
      outcome = await vendRetry(tx as TxRow, newRef, auth.email);
    } catch (e: any) {
      // Timeout after debit → refund the retry charge, never strand money.
      await failAndRefund({
        reference: newRef,
        description: "Admin retry timed out — refunded",
        providerStatus: "error",
        providerResponse: { error: String(e) },
      }).catch(() => {});
      await writeAudit(auth.email, auth.role, "tx.retry", reference, { to: newRef, outcome: "refunded_timeout" });
      return NextResponse.json({ ok: true, outcome: "refunded", reference: newRef, message: "Provider timed out — retry charge refunded" });
    }

    if (outcome.status === "failed") {
      await failAndRefund({
        reference: newRef,
        description: "Admin retry — failed, refunded",
        providerStatus: outcome.providerStatus,
        providerResponse: outcome.raw,
      });
    } else {
      await completeTransaction({
        reference: newRef,
        status: outcome.status,
        description: `Admin retry — ${tx.description || reference}`,
        token: outcome.token || outcome.pin,
        providerStatus: outcome.providerStatus,
        providerResponse: outcome.raw,
      });
    }
    await writeAudit(auth.email, auth.role, "tx.retry", reference, { to: newRef, outcome: outcome.status });
    return NextResponse.json({
      ok: true,
      outcome: outcome.status === "failed" ? "refunded" : "completed",
      reference: newRef,
      message: outcome.message || (outcome.status === "failed" ? "Retry failed — wallet refunded" : "Retry completed"),
    });
  }

  /* -------------------------------------------------------------- refund */
  if (action === "refund") {
    if (tx.kind !== "purchase") return NextResponse.json({ error: "Only purchases can be refunded" }, { status: 422 });
    if (tx.status === "failed") return NextResponse.json({ error: "Already failed and refunded" }, { status: 422 });

    if (tx.status === "pending") {
      await failAndRefund({
        reference,
        description: `Admin refund — ${tx.kind} of ₦${Number(tx.amount).toLocaleString()} refunded`,
        providerStatus: "admin_refunded",
        providerResponse: { by: auth.email, at: new Date().toISOString() },
      });
      await writeAudit(auth.email, auth.role, "tx.refund", reference, { outcome: "pending_refunded" });
      return NextResponse.json({ ok: true, outcome: "refunded" });
    }

    // Completed purchase: separate audited credit; record stays completed.
    const refundRef = `ADM-REFUND-${reference}`;
    const { data: existing } = await admin.from("wallet_transactions").select("reference").eq("reference", refundRef).maybeSingle();
    if (existing) return NextResponse.json({ error: "Already refunded by an admin" }, { status: 409 });
    const ok = await creditWallet(tx.user_id, Number(tx.amount), refundRef, `Admin refund — ${tx.description || reference}`);
    if (!ok) return NextResponse.json({ error: "Wallet credit failed" }, { status: 502 });
    await writeAudit(auth.email, auth.role, "tx.refund", reference, { outcome: "completed_refunded", refundReference: refundRef });
    return NextResponse.json({ ok: true, outcome: "refunded", reference: refundRef });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
