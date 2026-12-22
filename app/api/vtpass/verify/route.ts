// POST /api/vtpass/verify  { serviceID, billersCode, type? }
// Cable IUC lookup + electricity meter verification (VTPass /merchant-verify).
import { NextResponse } from "next/server";
import { vtpassVerifyMerchant } from "@/lib/vtpass";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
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

  try {
    const r = await vtpassVerifyMerchant(serviceID, billersCode, type);
    return NextResponse.json(
      { ok: r.ok, customerName: r.customerName, address: r.address, message: r.message },
      { status: r.ok ? 200 : 422 }
    );
  } catch (e) {
    return NextResponse.json({ error: "Verification request failed: " + String(e) }, { status: 502 });
  }
}
