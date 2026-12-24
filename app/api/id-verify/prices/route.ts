// GET /api/id-verify/prices — effective NIN slip sell prices (panel > env
// > defaults) so the dashboard shows exactly what will be charged.
import { NextResponse } from "next/server";
import { pricingSummary } from "@/lib/pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const s = await pricingSummary();
  return NextResponse.json({
    slipPrices: s.slipPrices.map((x) => ({ value: x.value, sellPriceNgn: x.sellPriceNgn })),
  });
}
