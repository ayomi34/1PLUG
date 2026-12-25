// POST /api/vtpass/verify  { serviceID, billersCode, type? }
// Cable IUC + electricity meter verification via MZ Telecoms validate
// endpoints (path kept for dashboard compatibility; VTpass is retired).
// JAMB profile verification has no MZ equivalent yet, so exam lookups
// return a clean "unavailable" instead of pretending to verify. MZ's API
// has no validate endpoints (404 on every path probed 2026-12-24), so
// cable/meter lookups degrade to "unverified" — the vend call itself
// confirms the number, and a bad number refunds cleanly.
//
// Interswitch-first (when configured): cable IUC / electricity meter
// lookups go through Interswitch's validatecustomers API — a READ-ONLY
// check (customer name + amount due), never a payment or debit. Definitive
// answers (valid, or recognised-invalid codes) are returned as-is;
// transient downstream errors and unmapped billers fall back to the MZ
// path above, preserving previous behaviour exactly. Rate-limited per
// user (60/hour) since validation endpoints can be used to probe numbers.
import { NextResponse } from "next/server";
import { mzConfig, mzVerifyIuc, mzVerifyMeter, MZ_BILL_PROVIDERS } from "@/lib/mztelecoms";
import { getUserFromRequest } from "@/lib/supabase";
import { interswitchConfig, iswGetBillers, iswGetPaymentItems, iswValidateCustomer } from "@/lib/interswitch";
import { isRateLimited, rateLimitResponse } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CABLE_IDS = new Set(["dstv", "gotv", "startimes"]);

function pick(v: any, re: RegExp, depth = 0): string | undefined {
  if (!v || depth > 4 || typeof v !== "object") return undefined;
  for (const [k, val] of Object.entries(v)) {
    if (re.test(k) && typeof val === "string" && val.trim()) return val.trim();
  }
  for (const val of Object.values(v)) {
    const hit = pick(val, re, depth + 1);
    if (hit) return hit;
  }
  return undefined;
}


// ---- Interswitch validate-only lookup (no debit) -----------------------------
const ISW_TRANSIENT = new Set(["70019", "90006"]); // downstream down / unavailable → fall back
const ISW_INVALID = new Set(["70013", "90001", "90002", "90003", "90007", "90008"]);

const normKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function iswPickBiller(billers: { id: number; name: string }[], hints: string[]) {
  for (const h of hints) {
    const hit = billers.find((b) => normKey(b.name).includes(normKey(h)));
    if (hit) return hit;
  }
  return undefined;
}

async function interswitchLookup(
  serviceID: string,
  billersCode: string,
  type?: string
): Promise<{ kind: "ok"; customerName: string } | { kind: "invalid"; message: string } | null> {
  try {
    let paymentCode: string | undefined;
    if (CABLE_IDS.has(serviceID)) {
      const hints: Record<string, string[]> = {
        dstv: ["multichoice limited", "dstv subscriptions", "dstv mobile", "multichoice paydirect2", "ifis dstv"],
        gotv: ["gotv"], // GOtv only — never validate against DSTV (Multichoice) items
        startimes: ["startimes", "star times"],
      };
      const billers = await iswGetBillers(2);
      const biller = iswPickBiller(billers, hints[serviceID] || []);
      if (!biller) return null;
      const items = await iswGetPaymentItems(biller.id);
      paymentCode = (items.find((i) => i.paymentCode) || items[0])?.paymentCode;
    } else {
      // Electricity: disco token from serviceID ("abuja-electric" → "abuja").
      const token = serviceID.replace(/-electric$/, "");
      const billers = await iswGetBillers(1);
      const matches = billers.filter((b) => normKey(b.name).includes(normKey(token)));
      if (!matches.length) return null;
      const prepaid = (type || "prepaid") === "prepaid";
      const biller =
        matches.find((b) => /buypower/i.test(b.name)) ||
        matches.find((b) => (prepaid ? /prepaid/i.test(b.name) : /postpaid|revpay/i.test(b.name))) ||
        matches[0];
      const items = await iswGetPaymentItems(biller.id);
      paymentCode = (items.find((i) => i.paymentCode) || items[0])?.paymentCode;
    }
    if (!paymentCode) return null;
    const v = await iswValidateCustomer({ paymentCode, customerId: billersCode });
    if (v.success) return { kind: "ok", customerName: v.fullName.trim() };
    if (ISW_TRANSIENT.has(v.responseCode)) {
      console.warn(`[verify] interswitch transient ${v.responseCode} for ${serviceID} — falling back`);
      return null;
    }
    if (ISW_INVALID.has(v.responseCode)) {
      return {
        kind: "invalid",
        message: v.responseDescription || "We could not verify that number — check it and try again.",
      };
    }
    return null;
  } catch (e: any) {
    console.warn(`[verify] interswitch lookup failed for ${serviceID}:`, e?.message || e);
    return null; // transport/catalogue failure → existing MZ path
  }
}

export async function POST(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Please log in to verify numbers." }, { status: 401 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const serviceID = String(body.serviceID || "");
  const billersCode = String(body.billersCode || "").trim();
  const type = body.type ? String(body.type) : undefined;
  if (!serviceID || !billersCode)
    return NextResponse.json({ error: "serviceID and billersCode are required" }, { status: 400 });

  const isCable = CABLE_IDS.has(serviceID);
  const mzProvider = MZ_BILL_PROVIDERS[serviceID];
  if (!isCable && !mzProvider) {
    return NextResponse.json(
      { ok: false, customerName: "", message: "Verification is temporarily unavailable for this service" },
      { status: 422 }
    );
  }
  if (await isRateLimited(req, "verify", 60, 3600, `verify:${(user as any).id}`)) {
    return rateLimitResponse("Too many verification attempts — please wait a while and try again.");
  }

  // Interswitch validate-only lookup (no payment, no debit) when configured.
  if (interswitchConfig().configured && (isCable || mzProvider)) {
    const hit = await interswitchLookup(serviceID, billersCode, type);
    if (hit?.kind === "ok") {
      return NextResponse.json({ ok: true, customerName: hit.customerName, address: "", source: "interswitch", message: "Verified" });
    }
    if (hit?.kind === "invalid") {
      return NextResponse.json({ ok: false, customerName: "", source: "interswitch", message: hit.message }, { status: 422 });
    }
    // null → transient/unmapped: fall through to the existing MZ path.
  }

  if (!mzConfig().live) {
    return NextResponse.json({ error: "Verification is not configured on the server" }, { status: 503 });
  }

  try {
    const data = isCable
      ? await mzVerifyIuc({ cable: serviceID, iuc: billersCode })
      : await mzVerifyMeter({ meter: billersCode, provider: mzProvider, type: type || "prepaid" });
    const ok = data?.status === true || data?.status === "true";
    const customerName =
      pick(data, /(customer_?name|account_?name|full_?name|subscriber_?name|owner_?name)/i) ||
      pick(data, /^name$/i) ||
      "";
    const address = pick(data, /(address|location)/i) || "";
    return NextResponse.json(
      {
        ok,
        customerName: ok ? customerName : "",
        address: ok ? address : "",
        message: String(data?.message || (ok ? "Verified" : "Verification failed — check the number and try again.")),
      },
      { status: ok ? 200 : 422 }
    );
  } catch (e: any) {
    if (e?.status === 404) {
      return NextResponse.json({ ok: true, customerName: "", address: "", unverified: true, message: "Number saved — it will be confirmed when you buy." });
    }
    return NextResponse.json({ error: "Verification request failed: " + String(e) }, { status: 502 });
  }
}
