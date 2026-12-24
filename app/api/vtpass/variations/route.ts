// GET /api/vtpass/variations?serviceID=...
// Plan catalogue for the dashboard (path kept for compatibility; VTpass is
// no longer used anywhere):
//   *-data  -> SMEPlug WALLET plans (code `sme-<planId>`, cost + markup)
//   others  -> built-in catalogue (cost + markup; exam overrides as floor)
// Falls back to the built-in catalogue when SMEPlug is not configured.
import { NextResponse } from "next/server";
import { smeplugConfig, smeListDataPlans } from "@/lib/smeplug";
import { isRateLimited } from "@/lib/rate-limit";
import { effectiveMarkupPercent, applyMarkupTo } from "@/lib/pricing";
import { EXAM_SELL_PRICE_OVERRIDES, fallbackPlansForService } from "@/lib/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const serviceID = new URL(req.url).searchParams.get("serviceID") || "";
  if (!serviceID) return NextResponse.json({ error: "serviceID query parameter is required" }, { status: 400 });
  if (await isRateLimited(req, "variations", 120, 60)) {
    return NextResponse.json({ error: "Too many requests — please wait a moment and try again." }, { status: 429 });
  }
  const pct = await effectiveMarkupPercent();
  try {
    if (serviceID.endsWith("-data") && smeplugConfig().live) {
      const plans = await smeListDataPlans(serviceID);
      if (plans.length) {
        return NextResponse.json({
          serviceID,
          source: "smeplug",
          markupPercent: pct,
          variations: plans.map((p) => ({ code: `sme-${p.planId}`, name: p.name, amount: applyMarkupTo(p.cost, pct) })),
        });
      }
    }
    const variations = fallbackPlansForService(serviceID).map((p) => {
      const marked = applyMarkupTo(p.amount, pct);
      const override = EXAM_SELL_PRICE_OVERRIDES[p.code];
      return { code: p.code, name: p.name, amount: override ? Math.max(override, marked) : marked };
    });
    return NextResponse.json({ serviceID, source: "catalogue", markupPercent: pct, variations });
  } catch (e) {
    return NextResponse.json({ error: "Could not load plans: " + String(e) }, { status: 502 });
  }
}
