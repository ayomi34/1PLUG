// GET /api/vtpass/variations?serviceID=mtn-data
// Proxies VTPass GET /service-variations (live plan list). Falls back to the
// built-in catalogue only if the live lookup fails; when VTPass keys are not
// configured at all it returns 503.
import { NextResponse } from "next/server";
import { vtpassGetVariations, vtpassConfig } from "@/lib/vtpass";
import { effectiveMarkupPercent } from "@/lib/pricing";
import { mzConfig } from "@/lib/mztelecoms";
import { mzDataDisplayPlans } from "@/lib/mz-plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const serviceID = new URL(req.url).searchParams.get("serviceID") || "";
  if (!serviceID) return NextResponse.json({ error: "serviceID query parameter is required" }, { status: 400 });
  if (!vtpassConfig().live) {
    return NextResponse.json({ error: "VTPass is not configured on the server (VTPASS_API_KEY / VTPASS_SECRET_KEY)" }, { status: 503 });
  }
  try {
    const { source, variations } = await vtpassGetVariations(serviceID);
    const pct = await effectiveMarkupPercent();
    // MZ data plans are listed first on the website (code "mz-<MZ plan id>"),
    // followed by VTpass-only plans. mz- codes are resolved server-side in
    // /api/vtpass/pay (price + direct MZ vending by plan ID).
    if (mzConfig().live && serviceID.endsWith("-data")) {
      const display = mzDataDisplayPlans(serviceID, variations).map((pl) => ({ code: pl.code, name: pl.name, amount: pl.amount }));
      return NextResponse.json({
        serviceID,
        source: source === "live" ? "mz+vtpass-live" : "mz+vtpass-catalogue",
        markupPercent: pct,
        variations: display,
      });
    }
    return NextResponse.json({ serviceID, source, markupPercent: pct, variations });
  } catch (e) {
    return NextResponse.json({ error: "Could not load plans: " + String(e) }, { status: 502 });
  }
}
