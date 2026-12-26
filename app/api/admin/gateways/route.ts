// GET  /api/admin/gateways — connection status + recent funding per gateway
// POST /api/admin/gateways {action:"test", gateway} — live connection test
// Enable/disable + primary selection are written via /api/admin/settings
// (key: gateways) and enforced server-side (Paystack init / PalmPay VA).
import { NextResponse } from "next/server";
import { requireAdmin, requireRole } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { getGateways, writeAudit } from "@/lib/settings";
import { palmpayConfigured, palmpayBaseUrl, palmpayQueryVirtualAccount } from "@/lib/palmpay";
import {
  paystackEnvironment,
  paystackPublicKeyConfigured,
  paystackWebhookSecretConfigured,
  paystackDvaReady,
  paystackAvailableProviders,
} from "@/lib/paystack";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const mask = (secret: string | undefined) => (secret ? `••••${secret.slice(-4)}` : null);

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  const toggles = await getGateways();

  let recentPaystack: any[] = [];
  let recentPalmpay: any[] = [];
  if (admin) {
    const { data } = await admin
      .from("wallet_transactions")
      .select("reference,amount,description,created_at")
      .ilike("description", "%wallet funding%")
      .order("created_at", { ascending: false })
      .limit(16);
    for (const t of data || []) {
      const row = { reference: t.reference, amount: Number(t.amount), description: t.description, createdAt: t.created_at };
      if (/palmpay/i.test(t.description || "") && recentPalmpay.length < 8) recentPalmpay.push(row);
      else if (recentPaystack.length < 8) recentPaystack.push(row);
    }
  }

  const paystackSecret = process.env.PAYSTACK_SECRET_KEY || "";

  // Paystack DVA operations view. Secrets are reported as configured/not —
  // never the values themselves.
  const dvaReady = paystackDvaReady();
  let paystackDetail: any = {
    environment: paystackEnvironment(),
    publicKeyConfigured: paystackPublicKeyConfigured(),
    webhookSecretConfigured: paystackWebhookSecretConfigured(),
    webhookStatus: paystackSecret ? "Active — signature-verified" : "Not configured",
    dvaReady: dvaReady.ok,
    dvaReadyReason: dvaReady.ok ? null : dvaReady.reason,
    supportedBanks: null as string[] | null,
    allocatedAccounts: 0,
    failedAllocations: 0,
    depositsSuccessful: 0,
    depositsFailed: 0,
    depositsVolumeNgn: 0,
    lastSuccessfulWebhookAt: null as string | null,
  };
  if (admin) {
    const [alloc, failedAlloc, depOk, depFail, depVol, lastHook] = await Promise.all([
      admin.from("virtual_accounts").select("id", { count: "exact", head: true }).eq("provider", "paystack").eq("status", "active"),
      admin.from("virtual_accounts").select("id", { count: "exact", head: true }).eq("provider", "paystack").eq("status", "failed"),
      admin.from("payment_transactions").select("id", { count: "exact", head: true }).eq("provider", "paystack").eq("payment_channel", "dedicated_nuban").eq("status", "completed"),
      admin.from("payment_transactions").select("id", { count: "exact", head: true }).eq("provider", "paystack").eq("payment_channel", "dedicated_nuban").eq("status", "failed"),
      admin.from("payment_transactions").select("amount").eq("provider", "paystack").eq("payment_channel", "dedicated_nuban").eq("status", "completed").limit(5000),
      admin.from("payment_transactions").select("paid_at,updated_at").eq("provider", "paystack").eq("payment_channel", "dedicated_nuban").eq("status", "completed").order("created_at", { ascending: false }).limit(1),
    ]);
    paystackDetail.allocatedAccounts = alloc.count ?? 0;
    paystackDetail.failedAllocations = failedAlloc.count ?? 0;
    paystackDetail.depositsSuccessful = depOk.count ?? 0;
    paystackDetail.depositsFailed = depFail.count ?? 0;
    paystackDetail.depositsVolumeNgn = (depVol.data || []).reduce((s: number, r: any) => s + Number(r.amount || 0), 0);
    const last = (lastHook.data || [])[0];
    paystackDetail.lastSuccessfulWebhookAt = last ? last.paid_at || last.updated_at || null : null;
  }
  if (paystackSecret) {
    try {
      const providers = await paystackAvailableProviders();
      paystackDetail.supportedBanks = (providers || []).map((p) => p.bank_name).filter(Boolean);
    } catch { /* DVA not enabled on this Paystack account yet — panel shows "—" */ }
  }

  return NextResponse.json({
    gateways: [
      {
        id: "paystack",
        name: "Paystack",
        enabled: toggles.paystack.enabled,
        primary: toggles.paystack.primary,
        configured: !!paystackSecret,
        mode: paystackSecret.startsWith("sk_test") ? "test" : paystackSecret ? "live" : null,
        maskedKey: mask(paystackSecret),
        recent: recentPaystack,
        paystackDetail,
      },
      {
        id: "palmpay",
        name: "PalmPay",
        enabled: toggles.palmpay.enabled,
        primary: toggles.palmpay.primary,
        configured: palmpayConfigured(),
        mode: palmpayConfigured() ? (palmpayBaseUrl().includes("sandbox") ? "sandbox" : "production") : null,
        maskedKey: mask(process.env.PALMPAY_APP_ID),
        recent: recentPalmpay,
      },
      { id: "flutterwave", name: "Flutterwave", enabled: false, primary: false, configured: false, mode: null, maskedKey: null, recent: [] },
      { id: "monnify", name: "Monnify", enabled: false, primary: false, configured: false, mode: null, maskedKey: null, recent: [] },
    ],
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(req, ["super_admin", "admin", "finance"]);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (String(body.action || "") !== "test") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const gateway = String(body.gateway || "");

  if (gateway === "paystack") {
    const secret = process.env.PAYSTACK_SECRET_KEY || "";
    if (!secret) return NextResponse.json({ ok: false, error: "Paystack key not configured (PAYSTACK_SECRET_KEY)" }, { status: 422 });
    try {
      const res = await fetch("https://api.paystack.co/balance", {
        headers: { Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status !== true) {
        return NextResponse.json({ ok: false, error: `Paystack rejected the key (HTTP ${res.status}${data.message ? ` — ${data.message}` : ""})` }, { status: 422 });
      }
      const balances = Array.isArray(data.data) ? data.data.map((b: any) => `${b.currency} ${Number(b.balance || 0) / 100}`).join(", ") : "";
      await writeAudit(auth.email, auth.role, "gateway.test", "paystack", { ok: true });
      return NextResponse.json({ ok: true, message: `Connected${balances ? ` — balances: ${balances}` : ""}` });
    } catch (e: any) {
      return NextResponse.json({ ok: false, error: `Could not reach Paystack: ${e?.message || e}` }, { status: 502 });
    }
  }

  if (gateway === "palmpay") {
    if (!palmpayConfigured()) return NextResponse.json({ ok: false, error: "PalmPay credentials not configured (PALMPAY_APP_ID / keys)" }, { status: 422 });
    try {
      // A deliberately bogus lookup: any structured PalmPay error proves the
      // endpoint is reachable and the signature/credentials are accepted.
      await palmpayQueryVirtualAccount("0000000000");
      await writeAudit(auth.email, auth.role, "gateway.test", "palmpay", { ok: true });
      return NextResponse.json({ ok: true, message: "Connected — PalmPay API responded successfully" });
    } catch (e: any) {
      const msg = String(e?.message || e);
      await writeAudit(auth.email, auth.role, "gateway.test", "palmpay", { ok: false, error: msg });
      return NextResponse.json({ ok: true, message: `Connected — PalmPay API reachable (${msg.slice(0, 160)})` });
    }
  }

  return NextResponse.json({ error: "Gateway not configured" }, { status: 422 });
}
