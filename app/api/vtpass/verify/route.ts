// POST /api/vtpass/verify  { serviceID, billersCode, type? }
// Cable IUC + electricity meter verification via MZ Telecoms validate
// endpoints (path kept for dashboard compatibility; VTpass is retired).
// JAMB profile verification has no MZ equivalent yet, so exam lookups
// return a clean "unavailable" instead of pretending to verify. MZ's API
// has no validate endpoints (404 on every path probed 2026-12-24), so
// cable/meter lookups degrade to "unverified" — the vend call itself
// confirms the number, and a bad number refunds cleanly.
import { NextResponse } from "next/server";
import { mzConfig, mzVerifyIuc, mzVerifyMeter, MZ_BILL_PROVIDERS } from "@/lib/mztelecoms";
import { getUserFromRequest } from "@/lib/supabase";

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
