// Price regulation (Admin -> Pricing & Profit).
// GET  /api/admin/pricing — effective prices + where each comes from.
// POST /api/admin/pricing {markupPercent?, slipPrices?} — panel overrides,
//      stored in app_settings["pricing"] and applied immediately
//      (panel > env > code defaults). Roles: super_admin/admin/finance.
import { NextResponse } from "next/server";
import { requireAdmin, requireRole } from "@/lib/admin";
import { getPricing, setRawSetting, writeAudit } from "@/lib/settings";
import { pricingSummary } from "@/lib/pricing";
import { NIN_SLIP_OPTIONS, type NinSlipType } from "@/lib/id-slip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EDIT_ROLES = ["super_admin", "admin", "finance"] as const;
const SLIP_TYPES = new Set<string>(NIN_SLIP_OPTIONS.map((o) => o.value));

const canEdit = (role: string) => (EDIT_ROLES as readonly string[]).includes(role);

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const summary = await pricingSummary();
  return NextResponse.json({ ...summary, canEdit: canEdit(auth.role) });
}

export async function POST(req: Request) {
  const auth = await requireRole(req, [...EDIT_ROLES]);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const current = await getPricing();
  const next: { markupPercent: number | null; slipPrices: Record<string, number> } = {
    markupPercent: current.markupPercent,
    slipPrices: { ...current.slipPrices },
  };

  if ("markupPercent" in body) {
    const v = body.markupPercent;
    if (v === null) {
      next.markupPercent = null; // fall back to env/default
    } else {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 200) {
        return NextResponse.json({ error: "VTpass markup must be between 0% and 200%" }, { status: 400 });
      }
      next.markupPercent = n;
    }
  }

  if ("slipPrices" in body) {
    const sp = body.slipPrices;
    if (!sp || typeof sp !== "object" || Array.isArray(sp)) {
      return NextResponse.json({ error: "slipPrices must be an object" }, { status: 400 });
    }
    for (const [key, value] of Object.entries(sp)) {
      if (!SLIP_TYPES.has(key)) {
        return NextResponse.json({ error: `Unknown slip type: ${key}` }, { status: 400 });
      }
      if (value === null) {
        delete next.slipPrices[key]; // clear panel override
        continue;
      }
      const n = Number(value);
      if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) {
        return NextResponse.json({ error: `Invalid price for ${key}` }, { status: 400 });
      }
      next.slipPrices[key] = n;
    }
  }

  const ok = await setRawSetting("pricing", next);
  if (!ok) return NextResponse.json({ error: "Failed to save pricing settings" }, { status: 500 });

  await writeAudit(auth.email, auth.role, "pricing.update", "pricing", {
    markupPercent: next.markupPercent,
    slipPrices: next.slipPrices,
  });
  const summary = await pricingSummary();
  return NextResponse.json({ ...summary, canEdit: true });
}
