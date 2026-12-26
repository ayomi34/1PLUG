// GET /api/admin/services-overview — rows for the redesigned VTU Services
// table: built from the live vtu_services settings + catalog list prices
// (markup-applied) + real purchase success/last-used from wallet_transactions.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { getVtuServices } from "@/lib/settings";
import { effectiveMarkupPercent, effectiveSlipPrice, applyMarkupTo } from "@/lib/pricing";
import { NETWORKS, DATA_PLANS, CABLE_PROVIDERS, EXAMS, EXAM_SELL_PRICE_OVERRIDES } from "@/lib/catalog";
import { NIN_SLIP_OPTIONS } from "@/lib/id-slip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NET_LIST: [string, string][] = [["mtn", "MTN"], ["airtel", "Airtel"], ["glo", "Glo"], ["9mobile", "9mobile"]];
const CABLE_LIST: [string, string][] = [["dstv", "DStv"], ["gotv", "GOtv"], ["startimes", "StarTimes"]];
const DISCO_LIST: [string, string][] = [
  ["ibedc", "IBEDC"], ["ikedc", "IKEDC"], ["ekedc", "EKEDC"], ["aedc", "AEDC"], ["bedc", "BEDC"],
  ["phed", "PHED"], ["kaedco", "KAEDCO"], ["kedco", "KEDCO"], ["eedc", "EEDC"], ["jedc", "JED"], ["aba", "ABA"],
];
const EXAM_LIST: [string, string][] = [["waec", "WAEC"], ["neco", "NECO"], ["jamb", "JAMB"], ["nabteb", "NABTEB"]];

const fmtN = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const svc: any = await getVtuServices();
  const markup = await effectiveMarkupPercent();
  const rangeLabel = (amounts: number[]) => {
    if (!amounts.length) return "Any amount";
    const sell = amounts.map((a) => applyMarkupTo(a, markup));
    const min = Math.min(...sell);
    const max = Math.max(...sell);
    return min === max ? fmtN(min) : `${fmtN(min)} – ${fmtN(max)}`;
  };

  const masterOn = svc.enabled !== false;
  const smeOn = svc.providers?.smeplug !== false;
  const mzOn = svc.providers?.mz !== false;

  type Row = {
    id: string; name: string; category: string; categoryLabel: string; provider: string;
    logo: string | null; color: string | null; enabled: boolean; priceLabel: string;
    toggle: any;
  };
  const rows: Row[] = [];

  for (const [net, label] of NET_LIST) {
    const nw = NETWORKS.find((n) => n.id === net);
    const chipOn = svc.airtime?.networks?.[net] !== false;
    rows.push({
      id: `airtime-${net}`, name: `${label} Airtime`, category: "airtime", categoryLabel: "Airtime",
      provider: "SMEPlug", logo: nw?.logo || null, color: nw?.color || null,
      enabled: masterOn && smeOn && svc.airtime?.enabled !== false && chipOn,
      priceLabel: "Any amount",
      toggle: { kind: "chip", section: "airtime", group: "networks", key: net },
    });
    const chipOnD = svc.data?.networks?.[net] !== false;
    rows.push({
      id: `data-${net}`, name: `${label} Data`, category: "data", categoryLabel: "Data",
      provider: "SMEPlug", logo: nw?.logo || null, color: nw?.color || null,
      enabled: masterOn && smeOn && svc.data?.enabled !== false && chipOnD,
      priceLabel: rangeLabel((DATA_PLANS[net] || []).map((p) => p.amount)),
      toggle: { kind: "chip", section: "data", group: "networks", key: net },
    });
  }

  for (const [id, label] of CABLE_LIST) {
    const cp = CABLE_PROVIDERS.find((c) => c.id === id);
    rows.push({
      id: `cable-${id}`, name: label, category: "cable", categoryLabel: "Cable TV",
      provider: "MZ Telecoms", logo: cp?.logo || null, color: null,
      enabled: masterOn && mzOn && svc.cable?.enabled !== false && svc.cable?.providers?.[id] !== false,
      priceLabel: rangeLabel((cp?.plans || []).map((p) => p.amount)),
      toggle: { kind: "chip", section: "cable", group: "providers", key: id },
    });
  }

  for (const [id, label] of DISCO_LIST) {
    rows.push({
      id: `elec-${id}`, name: `${label} Electricity`, category: "electricity", categoryLabel: "Electricity",
      provider: "MZ Telecoms", logo: null, color: null,
      enabled: masterOn && mzOn && svc.electricity?.enabled !== false && svc.electricity?.discos?.[id] !== false,
      priceLabel: "Any amount",
      toggle: { kind: "chip", section: "electricity", group: "discos", key: id },
    });
  }

  for (const [id, label] of EXAM_LIST) {
    const ex = EXAMS.find((e) => e.id === id);
    const amt = ex ? (EXAM_SELL_PRICE_OVERRIDES[ex.variationCode] ?? ex.amount) : 0;
    rows.push({
      id: `exam-${id}`, name: label, category: "exam", categoryLabel: "Exam PIN",
      provider: "MZ Telecoms", logo: null, color: null,
      enabled: masterOn && mzOn && svc.exam?.enabled !== false && svc.exam?.products?.[id] !== false,
      priceLabel: ex ? rangeLabel([amt]) : "—",
      toggle: { kind: "chip", section: "exam", group: "products", key: id },
    });
  }

  const slipPrices = await Promise.all(NIN_SLIP_OPTIONS.map((o) => effectiveSlipPrice(o.value)));
  rows.push({
    id: "idslip", name: "ID Slip (NIN)", category: "nin-slip", categoryLabel: "ID Slip",
    provider: "MZ Telecoms", logo: null, color: null,
    enabled: masterOn && mzOn && svc.id_slip?.enabled !== false,
    priceLabel: rangeLabel(slipPrices),
    toggle: { kind: "major", section: "id_slip" },
  });

  // Real usage: purchases from the last 60 days grouped to rows.
  const cutoff60 = new Date(Date.now() - 60 * 86400 * 1000).toISOString();
  const cutoff30 = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
  const { data: txns } = await admin
    .from("wallet_transactions")
    .select("category,service_id,description,status,created_at")
    .eq("kind", "purchase")
    .gte("created_at", cutoff60)
    .order("created_at", { ascending: false })
    .limit(20000);

  const netKeys = ["9mobile", "mtn", "airtel", "glo"];
  const discoKeys = DISCO_LIST.map(([k]) => k).sort((a, b) => b.length - a.length);
  const matchRow = (tx: any): string | null => {
    const hay = `${tx.service_id || ""} ${tx.description || ""}`.toLowerCase();
    const cat = String(tx.category || "");
    if (cat === "airtime" || cat === "data") {
      const net = netKeys.find((n) => hay.includes(n));
      return net ? `${cat}-${net}` : null;
    }
    if (cat === "cable") {
      const c = CABLE_LIST.map(([k]) => k).find((k) => hay.includes(k));
      return c ? `cable-${c}` : null;
    }
    if (cat === "electricity") {
      const dkey = discoKeys.find((k) => hay.includes(k));
      return dkey ? `elec-${dkey}` : null;
    }
    if (cat === "exam") {
      const e = EXAM_LIST.map(([k]) => k).find((k) => hay.includes(k));
      return e ? `exam-${e}` : null;
    }
    if (cat === "nin-slip") return "idslip";
    return null;
  };

  type Agg = { c30: number; done30: number; fail30: number; last: string | null; prev30: number };
  const agg = new Map<string, Agg>();
  let purchases30 = 0;
  let purchasesPrev30 = 0;
  for (const tx of txns || []) {
    const rid = matchRow(tx);
    if (!rid) continue;
    const a = agg.get(rid) || { c30: 0, done30: 0, fail30: 0, last: null, prev30: 0 };
    if (!a.last) a.last = tx.created_at;
    if (tx.created_at >= cutoff30) {
      a.c30++;
      purchases30++;
      if (tx.status === "completed") a.done30++;
      if (tx.status === "failed") a.fail30++;
    } else {
      a.prev30++;
      purchasesPrev30++;
    }
    agg.set(rid, a);
  }

  const outRows = rows.map((r) => {
    const a = agg.get(r.id);
    const denom = (a?.done30 || 0) + (a?.fail30 || 0);
    return {
      ...r,
      successRate: denom > 0 ? Math.round(((a!.done30 / denom) * 100) * 10) / 10 : null,
      lastUsedAt: a?.last || null,
    };
  });

  return NextResponse.json({
    rows: outRows,
    stats: {
      totalServices: rows.length,
      activeServices: rows.filter((r) => r.enabled).length,
      disabledServices: rows.filter((r) => !r.enabled).length,
      purchases30d: purchases30,
    },
    deltas: {
      purchasesPct: purchasesPrev30 > 0 ? Math.round(((purchases30 - purchasesPrev30) / purchasesPrev30) * 1000) / 10 : null,
    },
  });
}
