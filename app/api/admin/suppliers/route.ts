// GET  /api/admin/suppliers — VTU supplier status for the admin panel:
//   configured? current float balance? low-balance flag per supplier.
//   (API keys stay server-side; balances are read live from each provider.)
// POST /api/admin/suppliers {action:"test", supplier:"mz"|"smeplug"}
//   — fresh balance read as a live connection test. Audited.
import { NextResponse } from "next/server";
import { requireAdmin, requireRole } from "@/lib/admin";
import { writeAudit } from "@/lib/settings";
import {
  mzConfig, mzBalance, mzIsLowBalance, mzInvalidateBalanceCache,
} from "@/lib/mztelecoms";
import {
  smeplugConfig, smeplugBalance, smeplugIsLowBalance, smeplugInvalidateBalanceCache,
  smeplugPlanCounts, smeplugPlansDiagnostic,
} from "@/lib/smeplug";
import { vtpassConfig } from "@/lib/vtpass";
import { formatNgn } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function supplierStatus() {
  const mzLive = mzConfig().live;
  const smeLive = smeplugConfig().live;
  return {
    mz: {
      id: "mz",
      name: "MZ Telecoms",
      configured: mzLive,
      balance: mzLive ? await mzBalance().catch(() => null) : null,
      lowBalance: mzLive ? await mzIsLowBalance().catch(() => false) : false,
    },
    smeplug: {
      id: "smeplug",
      name: "SMEPlug",
      configured: smeLive,
      balance: smeLive ? await smeplugBalance().catch(() => null) : null,
      lowBalance: smeLive ? await smeplugIsLowBalance().catch(() => false) : false,
      planCounts: smeLive ? await smeplugPlanCounts().catch(() => null) : null,
      plansDiagnostic: smeLive ? smeplugPlansDiagnostic() : null,
    },
    vtpass: {
      id: "vtpass",
      name: "VTpass",
      configured: vtpassConfig().live,
      balance: null,
      lowBalance: false,
    },
  };
}

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const suppliers = await supplierStatus();
  return NextResponse.json({ suppliers });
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
  const supplier = String(body.supplier || "");

  if (supplier === "mz") {
    if (!mzConfig().live) return NextResponse.json({ ok: false, error: "MZ Telecoms is not configured (MZ_API_KEY)" }, { status: 422 });
    mzInvalidateBalanceCache();
    const bal = await mzBalance();
    if (bal === null) {
      await writeAudit(auth.email, auth.role, "supplier.test", "mz", { ok: false, error: "balance unreadable" });
      return NextResponse.json({ ok: false, error: "Could not read the MZ balance — check the API key" }, { status: 502 });
    }
    await writeAudit(auth.email, auth.role, "supplier.test", "mz", { ok: true, balance: bal });
    return NextResponse.json({ ok: true, message: `Connected — MZ float is ${formatNgn(bal)}` });
  }

  if (supplier === "smeplug") {
    if (!smeplugConfig().live) return NextResponse.json({ ok: false, error: "SMEPlug is not configured (SMEPLUG_SECRET_KEY)" }, { status: 422 });
    smeplugInvalidateBalanceCache();
    const bal = await smeplugBalance();
    if (bal === null) {
      await writeAudit(auth.email, auth.role, "supplier.test", "smeplug", { ok: false, error: "balance unreadable" });
      return NextResponse.json({ ok: false, error: "Could not read the SMEPlug balance — check the API key" }, { status: 502 });
    }
    await writeAudit(auth.email, auth.role, "supplier.test", "smeplug", { ok: true, balance: bal });
    return NextResponse.json({ ok: true, message: `Connected — SMEPlug float is ${formatNgn(bal)}` });
  }

  return NextResponse.json({ error: "Unknown supplier" }, { status: 400 });
}
