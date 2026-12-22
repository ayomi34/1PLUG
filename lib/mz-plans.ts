// MZ Telecoms plan catalogue (from the tables on MZ's logged-in Developer
// page, verified against the live API) + name-based matching to VTpass plan
// names. Matching by name at purchase time (instead of hard-coding VTpass
// variation codes) keeps it working across VTpass catalogue changes and the
// sandbox/live difference. Only plans MZ currently reports as available are
// listed; anything unmatched is served by VTpass automatically.
//
// Data categories: SME / CG / GIFTING only. MZ "DC" plans are excluded until
// their direct-to-line behaviour is confirmed.
export interface MzDataPlan { id: string; network: string; sizeMB: number; category: string }
export interface MzCablePlan { id: string; provider: string; key: string; duration: string; mode: string | null; label: string }

export const MZ_DATA_CATALOG: MzDataPlan[] = [
  { id: "47", network: "airtel", sizeMB: 500, category: "CG" },
  { id: "117", network: "airtel", sizeMB: 500, category: "GIFTING" },
  { id: "1", network: "airtel", sizeMB: 500, category: "SME" },
  { id: "48", network: "airtel", sizeMB: 1000, category: "CG" },
  { id: "170", network: "airtel", sizeMB: 1000, category: "GIFTING" },
  { id: "2", network: "airtel", sizeMB: 1000, category: "SME" },
  { id: "110", network: "airtel", sizeMB: 1000, category: "SME" },
  { id: "171", network: "airtel", sizeMB: 1500, category: "GIFTING" },
  { id: "172", network: "airtel", sizeMB: 2000, category: "CG" },
  { id: "111", network: "airtel", sizeMB: 2000, category: "SME" },
  { id: "173", network: "airtel", sizeMB: 3000, category: "CG" },
  { id: "114", network: "airtel", sizeMB: 3000, category: "SME" },
  { id: "174", network: "airtel", sizeMB: 4000, category: "CG" },
  { id: "177", network: "airtel", sizeMB: 4000, category: "GIFTING" },
  { id: "115", network: "airtel", sizeMB: 4000, category: "SME" },
  { id: "179", network: "airtel", sizeMB: 6000, category: "GIFTING" },
  { id: "182", network: "airtel", sizeMB: 6000, category: "SME" },
  { id: "175", network: "airtel", sizeMB: 8000, category: "CG" },
  { id: "176", network: "airtel", sizeMB: 10000, category: "CG" },
  { id: "261", network: "airtel", sizeMB: 20000, category: "GIFTING" },
  { id: "205", network: "etisalat", sizeMB: 500, category: "CG" },
  { id: "161", network: "etisalat", sizeMB: 500, category: "SME" },
  { id: "206", network: "etisalat", sizeMB: 1000, category: "CG" },
  { id: "208", network: "etisalat", sizeMB: 2000, category: "CG" },
  { id: "209", network: "etisalat", sizeMB: 3000, category: "CG" },
  { id: "210", network: "etisalat", sizeMB: 4000, category: "CG" },
  { id: "211", network: "etisalat", sizeMB: 5000, category: "CG" },
  { id: "212", network: "etisalat", sizeMB: 10000, category: "CG" },
  { id: "26", network: "glo", sizeMB: 200, category: "CG" },
  { id: "27", network: "glo", sizeMB: 500, category: "CG" },
  { id: "64", network: "glo", sizeMB: 500, category: "CG" },
  { id: "95", network: "glo", sizeMB: 750, category: "SME" },
  { id: "28", network: "glo", sizeMB: 1000, category: "CG" },
  { id: "66", network: "glo", sizeMB: 1000, category: "CG" },
  { id: "186", network: "glo", sizeMB: 1000, category: "GIFTING" },
  { id: "98", network: "glo", sizeMB: 1000, category: "SME" },
  { id: "96", network: "glo", sizeMB: 1500, category: "SME" },
  { id: "29", network: "glo", sizeMB: 2000, category: "CG" },
  { id: "97", network: "glo", sizeMB: 2500, category: "SME" },
  { id: "30", network: "glo", sizeMB: 3000, category: "CG" },
  { id: "188", network: "glo", sizeMB: 3000, category: "GIFTING" },
  { id: "184", network: "glo", sizeMB: 3000, category: "SME" },
  { id: "31", network: "glo", sizeMB: 5000, category: "CG" },
  { id: "189", network: "glo", sizeMB: 5000, category: "GIFTING" },
  { id: "185", network: "glo", sizeMB: 5000, category: "SME" },
  { id: "32", network: "glo", sizeMB: 10000, category: "CG" },
  { id: "190", network: "glo", sizeMB: 10000, category: "GIFTING" },
  { id: "147", network: "mtn", sizeMB: 500, category: "CG" },
  { id: "4", network: "mtn", sizeMB: 500, category: "GIFTING" },
  { id: "67", network: "mtn", sizeMB: 500, category: "SME" },
  { id: "191", network: "mtn", sizeMB: 500, category: "SME" },
  { id: "39", network: "mtn", sizeMB: 750, category: "CG" },
  { id: "82", network: "mtn", sizeMB: 1000, category: "CG" },
  { id: "148", network: "mtn", sizeMB: 1000, category: "CG" },
  { id: "137", network: "mtn", sizeMB: 1000, category: "GIFTING" },
  { id: "68", network: "mtn", sizeMB: 1000, category: "SME" },
  { id: "192", network: "mtn", sizeMB: 1000, category: "SME" },
  { id: "193", network: "mtn", sizeMB: 1000, category: "SME" },
  { id: "40", network: "mtn", sizeMB: 1500, category: "CG" },
  { id: "149", network: "mtn", sizeMB: 1500, category: "CG" },
  { id: "141", network: "mtn", sizeMB: 1500, category: "GIFTING" },
  { id: "150", network: "mtn", sizeMB: 2000, category: "CG" },
  { id: "143", network: "mtn", sizeMB: 2000, category: "GIFTING" },
  { id: "194", network: "mtn", sizeMB: 2000, category: "SME" },
  { id: "195", network: "mtn", sizeMB: 2000, category: "SME" },
  { id: "144", network: "mtn", sizeMB: 2500, category: "GIFTING" },
  { id: "151", network: "mtn", sizeMB: 3000, category: "CG" },
  { id: "196", network: "mtn", sizeMB: 3000, category: "SME" },
  { id: "145", network: "mtn", sizeMB: 3200, category: "GIFTING" },
  { id: "199", network: "mtn", sizeMB: 3500, category: "CG" },
  { id: "139", network: "mtn", sizeMB: 3500, category: "GIFTING" },
  { id: "146", network: "mtn", sizeMB: 4000, category: "GIFTING" },
  { id: "197", network: "mtn", sizeMB: 5000, category: "SME" },
  { id: "259", network: "mtn", sizeMB: 5500, category: "GIFTING" },
  { id: "201", network: "mtn", sizeMB: 6000, category: "CG" },
  { id: "204", network: "mtn", sizeMB: 7000, category: "GIFTING" },
  { id: "202", network: "mtn", sizeMB: 11000, category: "CG" },
];

export const MZ_CABLE_CATALOG: MzCablePlan[] = [
  { id: "57", provider: "startimes", key: "nova", duration: "monthly", mode: "dish", label: "Nova (Dish) - 1 Month" },
  { id: "58", provider: "startimes", key: "basic", duration: "monthly", mode: "antenna", label: "Basic (Antenna) - 1 Month" },
  { id: "59", provider: "startimes", key: "basic", duration: "monthly", mode: "dish", label: "Basic (Dish) - 1 Month" },
  { id: "60", provider: "startimes", key: "classic", duration: "monthly", mode: "antenna", label: "Classic (Antenna) - 1 Month" },
  { id: "61", provider: "startimes", key: "super", duration: "monthly", mode: "dish", label: "Super (Dish) - 1 Month" },
  { id: "62", provider: "startimes", key: "nova", duration: "weekly", mode: "antenna", label: "Nova (Antenna) - 1 Week" },
  { id: "63", provider: "startimes", key: "basic", duration: "weekly", mode: "antenna", label: "Basic (Antenna) - 1 Week" },
  { id: "263", provider: "dstv", key: "premium", duration: "monthly", mode: null, label: "DStv Premium" },
  { id: "264", provider: "dstv", key: "premium-french", duration: "monthly", mode: null, label: "DStv Premium + French" },
  { id: "265", provider: "dstv", key: "great-wall", duration: "monthly", mode: null, label: "DStv Great Wall" },
  { id: "266", provider: "dstv", key: "french-11", duration: "monthly", mode: null, label: "DStv French 11" },
  { id: "267", provider: "dstv", key: "select", duration: "monthly", mode: null, label: "Dstv Select E36" },
  { id: "268", provider: "dstv", key: "sports", duration: "monthly", mode: null, label: "Dstv Sports E36" },
  { id: "269", provider: "dstv", key: "starter", duration: "monthly", mode: null, label: "Dstv Starter E36" },
  { id: "270", provider: "gotv", key: "easy", duration: "monthly", mode: null, label: "Gotv Easy" },
  { id: "271", provider: "gotv", key: "starter", duration: "monthly", mode: null, label: "Gotv Starter" },
  { id: "272", provider: "gotv", key: "select", duration: "monthly", mode: null, label: "Gotv Select" },
  { id: "274", provider: "startimes", key: "basic", duration: "weekly", mode: "dish", label: "Basic (Dish) - 1 Week" },
  { id: "275", provider: "startimes", key: "classic", duration: "weekly", mode: "antenna", label: "Classic (Antenna) - 1 Week" },
  { id: "276", provider: "startimes", key: "super", duration: "weekly", mode: "dish", label: "Super (Dish) - 1 Week" },
  { id: "277", provider: "startimes", key: "chinese", duration: "monthly", mode: "dish", label: "Chinese (Dish) - 1 month" },
  { id: "278", provider: "startimes", key: "nova", duration: "monthly", mode: "antenna", label: "Nova (Antenna) - 1 Month" },
  { id: "279", provider: "startimes", key: "classic", duration: "weekly", mode: "dish", label: "Classic (Dish) - 1 Week" },
  { id: "280", provider: "startimes", key: "classic", duration: "monthly", mode: "dish", label: "Classic (Dish) - 1 Month" },
  { id: "281", provider: "startimes", key: "nova", duration: "weekly", mode: "dish", label: "Nova (Dish) - 1 Week" },
  { id: "282", provider: "startimes", key: "super", duration: "weekly", mode: "antenna", label: "Super (Antenna) - 1 Week" },
  { id: "283", provider: "startimes", key: "super", duration: "monthly", mode: "antenna", label: "Super (Antenna) - 1 Month" },
  { id: "284", provider: "startimes", key: "classic", duration: "weekly", mode: "dish", label: "Classic (Dish) - 1 Week" },
  { id: "285", provider: "startimes", key: "global", duration: "monthly", mode: "dish", label: "Global (Dish) - 1 Month" },
  { id: "286", provider: "startimes", key: "global", duration: "weekly", mode: "dish", label: "Global (Dish) - 1Week" },
  { id: "287", provider: "startimes", key: "shs", duration: "weekly", mode: null, label: "Startimes SHS - Weekly" },
  { id: "288", provider: "startimes", key: "shs", duration: "weekly", mode: null, label: "Startimes SHS - Weekly" },
  { id: "289", provider: "startimes", key: "shs", duration: "weekly", mode: null, label: "Startimes SHS - Weekly" },
  { id: "290", provider: "startimes", key: "shs", duration: "weekly", mode: null, label: "Startimes SHS - Weekly" },
  { id: "291", provider: "startimes", key: "shs", duration: "monthly", mode: null, label: "Startimes SHS - Monthly" },
  { id: "292", provider: "startimes", key: "shs", duration: "monthly", mode: null, label: "Startimes SHS - Monthly" },
  { id: "293", provider: "startimes", key: "shs", duration: "monthly", mode: null, label: "Startimes SHS - Monthly" },
  { id: "294", provider: "startimes", key: "shs", duration: "monthly", mode: null, label: "Startimes SHS - Monthly" },
];

export function parseSizeMB(name: string): number | null {
  const m = name.match(/([\d.]+)\s*(GB|MB|TB)/i);
  if (!m) return null;
  const v = parseFloat(m[1]);
  if (!Number.isFinite(v)) return null;
  const unit = m[2].toUpperCase();
  return Math.round(unit === "GB" ? v * 1000 : unit === "TB" ? v * 1_000_000 : v);
}

/** Validity in days when the plan name states one; null when unstated. */
export function parseValidityDays(name: string): number | null {
  const m = name.match(/(\d+(?:\.\d+)?)\s*-?\s*(day|days|week|weeks|month|months|hour|hours|hr|hrs)/i);
  if (!m) return null;
  const v = parseFloat(m[1]);
  const u = m[2].toLowerCase();
  if (u.startsWith("hour") || u === "hr" || u === "hrs") return 0;
  if (u.startsWith("week")) return v * 7;
  if (u.startsWith("month")) return v * 30;
  return v;
}

function detectDataType(name: string): string | null {
  const u = name.toUpperCase();
  if (u.includes("GIFTING")) return "GIFTING";
  if (/\bSME\b/.test(u)) return "SME";
  if (u.includes("CORPORATE") || /\bCG\b/.test(u)) return "CG";
  return null;
}

/**
 * Find the MZ data plan for a VTpass plan name (same network + size, 30-day
 * validity assumed for SME/CG/GIFTING). Type preference: the VTpass name's
 * own type first, then SME > CG > GIFTING.
 */
export function mzMatchDataPlan(serviceID: string, planName?: string): string | undefined {
  if (!planName) return undefined;
  const network = serviceID.replace(/-data$/, "");
  const sizeMB = parseSizeMB(planName);
  if (!sizeMB) return undefined;
  const validity = parseValidityDays(planName);
  if (validity !== null && validity !== 30) return undefined;
  const detected = detectDataType(planName);
  const order = [...new Set([detected, "SME", "CG", "GIFTING"].filter(Boolean) as string[])];
  const cands = MZ_DATA_CATALOG.filter((p) => p.network === network && p.sizeMB === sizeMB);
  if (!cands.length) return undefined;
  cands.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || Number(a.id) - Number(b.id));
  return cands[0].id;
}

function cableDuration(n: string): string | null {
  if (/quarter|3\s*month/.test(n)) return "quarterly";
  if (/year/.test(n)) return "yearly";
  if (/week/.test(n)) return "weekly";
  if (/\bday\b|daily/.test(n)) return null; // MZ sells no daily cable plans
  return "monthly";
}

function cableKey(provider: string, n: string): string | null {
  // Add-on/combo products (ExtraView, Showmax bundles, streaming...) are not
  // plain MZ bouquets — leave them on VTpass.
  if (/extra\s*view|showmax|asia|stream|add-on|addon|indian/.test(n)) return null;
  if (provider === "dstv") {
    if (n.includes("premium") && n.includes("french") && !n.includes("compact")) return "premium-french";
    if (n.includes("great wall")) return "great-wall";
    if (n.includes("french 11")) return "french-11";
    if (n.includes("premium")) return /\bhd\b/.test(n) ? null : "premium";
    if (n.includes("select")) return "select";
    if (n.includes("sports")) return "sports";
    if (n.includes("starter")) return "starter";
    if (n.includes("padi")) return "padi";
    if (n.includes("yanga")) return "yanga";
    if (n.includes("confam")) return "confam";
    if (n.includes("compact plus") || n.includes("compact +")) return "compact-plus";
    if (n.includes("compact")) return "compact";
    return null;
  }
  if (provider === "gotv") {
    for (const w of ["smallie", "jinja", "jolli", "supa", "max", "lite", "easy", "starter", "select", "sports"])
      if (n.includes(w)) return w;
    return null;
  }
  if (provider === "startimes") {
    if (n.includes("shs")) return "shs";
    for (const w of ["nova", "basic", "classic", "super", "chinese", "global"]) if (n.includes(w)) return w;
    return null; // e.g. Smart — MZ does not sell it
  }
  return null;
}

/** Find the MZ cable plan for a VTpass plan name (same provider + bouquet). */
export function mzMatchCablePlan(serviceID: string, planName?: string): string | undefined {
  if (!planName) return undefined;
  const provider = serviceID.toLowerCase();
  const n = planName.toLowerCase();
  const key = cableKey(provider, n);
  const duration = cableDuration(n);
  if (!key || !duration) return undefined;
  const vtMode = provider === "startimes" ? (n.includes("dish") ? "dish" : n.includes("antenna") ? "antenna" : null) : null;
  const cands = MZ_CABLE_CATALOG.filter((p) => p.provider === provider && p.key === key && p.duration === duration);
  if (!cands.length) return undefined;
  const modeScore = (mode: string | null) =>
    mode === vtMode ? 0 : vtMode === null ? (mode === "antenna" ? 0 : mode === "dish" ? 1 : 2) : mode === null ? 1 : 2;
  cands.sort((a, b) => modeScore(a.mode) - modeScore(b.mode) || Number(a.id) - Number(b.id));
  return cands[0].id;
}

// ---- Display catalogue: MZ data plans listed on the website ----------------
// Sell prices: confirmed MZ cost (MZ_DATA_COSTS, filled from live test
// purchases) if known, else the matched VTpass plan's price, else a per-GB
// estimate from VTpass prices for that network. `vtCode` is the VTpass
// equivalent variation used for automatic fallback vending when MZ cannot
// fulfil an MZ-coded ("mz-<id>") plan.
export const MZ_DATA_COSTS: Record<string, number> = {};

export interface MzDisplayPlan { code: string; name: string; amount: number; vtCode?: string; mzId?: string }
export interface MzResolvedCode { mzId: string; name: string; amount: number; vtCode?: string }

const NETWORK_LABELS: Record<string, string> = { mtn: "MTN", airtel: "Airtel", glo: "Glo", etisalat: "9mobile" };
const CATEGORY_ORDER: Record<string, number> = { SME: 0, CG: 1, GIFTING: 2, DC: 3 };

function formatSizeMB(sizeMB: number): string {
  if (sizeMB >= 1000) {
    const gb = sizeMB / 1000;
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)}GB`;
  }
  return `${sizeMB}MB`;
}

function is30dOrUnstated(name: string): boolean {
  const v = parseValidityDays(name);
  return v === null || v === 30;
}

export function mzDataDisplayPlans(
  serviceID: string,
  vtVariations: { code: string; name: string; amount: number }[]
): MzDisplayPlan[] {
  const network = serviceID.replace(/-data$/, "");
  const label = NETWORK_LABELS[network] || network.toUpperCase();
  const vt = vtVariations.map((v) => ({ ...v, sizeMB: parseSizeMB(v.name), type: detectDataType(v.name) }));
  const usedVt = new Set<string>();
  const rates = vt
    .filter((v) => v.sizeMB && v.sizeMB >= 1000 && is30dOrUnstated(v.name))
    .map((v) => v.amount / (v.sizeMB! / 1000))
    .sort((a, b) => a - b);
  const medianRate = rates.length ? rates[Math.floor(rates.length / 2)] : 500;

  const catalog = MZ_DATA_CATALOG.filter((pl) => pl.network === network).sort(
    (a, b) => a.sizeMB - b.sizeMB || (CATEGORY_ORDER[a.category] ?? 9) - (CATEGORY_ORDER[b.category] ?? 9) || Number(a.id) - Number(b.id)
  );

  const out: MzDisplayPlan[] = [];
  const seenMz = new Set<string>();
  for (const pl of catalog) {
    // MZ lists some plans in both its data and data-card tables — show once.
    const dedupeKey = `${pl.sizeMB}|${pl.category}`;
    if (seenMz.has(dedupeKey)) continue;
    seenMz.add(dedupeKey);
    const exact = vt.find((v) => v.sizeMB === pl.sizeMB && v.type === pl.category && is30dOrUnstated(v.name));
    const sizeOnly = vt.find((v) => v.sizeMB === pl.sizeMB && is30dOrUnstated(v.name));
    const match = exact || sizeOnly;
    if (match) usedVt.add(match.code);
    const cost = MZ_DATA_COSTS[pl.id];
    const amount = cost ?? match?.amount ?? Math.max(100, Math.round((medianRate * (pl.sizeMB / 1000)) / 10) * 10);
    out.push({
      code: `mz-${pl.id}`,
      mzId: pl.id,
      name: `${label} ${formatSizeMB(pl.sizeMB)} ${pl.category} - 30 Days`,
      amount,
      vtCode: match?.code,
    });
  }
  for (const v of vtVariations) if (!usedVt.has(v.code)) out.push({ code: v.code, name: v.name, amount: v.amount });
  return out;
}

export function mzResolveMzDataCode(
  serviceID: string,
  code: string,
  vtVariations: { code: string; name: string; amount: number }[]
): MzResolvedCode | null {
  if (!code.startsWith("mz-")) return null;
  const found = mzDataDisplayPlans(serviceID, vtVariations).find((pl) => pl.code === code);
  if (!found || !found.mzId) return null;
  return { mzId: found.mzId, name: found.name, amount: found.amount, vtCode: found.vtCode };
}
