// SMEPlug developer API (https://smeplug.ng/api/v1) — Bearer secret-key auth
// (keys look like sk_live_… from dashboard → Settings → API).
// Server-side ONLY: the key must never reach the browser.
//
// Routing role: the ONLY supplier for airtime + data (MZ Telecoms covers
// cable / electricity / exam; VTpass is retired). Dormant until
// SMEPLUG_SECRET_KEY is set.
//
// Contract notes (endpoint probes + third-party client behaviour):
//   GET  /networks                 → network id map
//   GET  /account/balance          → { status, data: { balance, user } }
//   GET  /data/plans               → { status:true, data: { "1": [MTN], "2": [Airtel], "3": [9mobile], "4": [Glo] } }
//                                    plan fields: id/plan_id, name, price,
//                                    dispense_method ("WALLET" = wallet-funded)
//   POST /airtime/purchase         → { network_id, phone, amount, customer_reference }
//   POST /data/purchase            → { network_id, plan_id, phone, customer_reference }
//   purchase reply                 → { status:true, msg, data:{ reference, msg, current_status } }
//   GET  /transactions/requery     → status lookup by customer_reference
//   POST webhook (unsigned)        → { transaction:{ status, customer_reference, … } }
//                                    — always re-verified via requery before acting.

export function smeplugBaseUrl(): string {
  return (process.env.SMEPLUG_BASE_URL || "https://smeplug.ng/api/v1").replace(/\/+$/, "");
}

function smeplugKey(): string {
  return (process.env.SMEPLUG_SECRET_KEY || process.env.SMEPLUG_API_KEY || "").trim();
}

export function smeplugConfig(): { live: boolean; base: string } {
  return { live: !!smeplugKey(), base: smeplugBaseUrl() };
}

function smeplugHeaders(): Record<string, string> {
  const key = smeplugKey();
  if (!key) throw new Error("SMEPlug API key is not configured (SMEPLUG_SECRET_KEY)");
  return {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

async function smeplugRequest(path: string, init?: { method?: string; body?: Record<string, any>; timeoutMs?: number }): Promise<any> {
  const res = await fetch(`${smeplugBaseUrl()}${path}`, {
    method: init?.method || "GET",
    headers: smeplugHeaders(),
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(init?.timeoutMs || 30000),
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err: any = new Error(data?.msg || data?.message || data?.error || `SMEPlug API HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const smeplugGet = (path: string) => smeplugRequest(path);
export const smeplugPost = (path: string, body: Record<string, any>) =>
  smeplugRequest(path, { method: "POST", body });

// ---- Networks ---------------------------------------------------------------
// SMEPlug network ids: 1=MTN, 2=Airtel, 3=9mobile, 4=Glo.
export const SME_NETWORKS: Record<string, number> = {
  mtn: 1,
  airtel: 2,
  "9mobile": 3,
  glo: 4,
};

export function smeNetworkId(serviceOrNetwork: string): number | undefined {
  const key = String(serviceOrNetwork || "").toLowerCase().replace(/-data$/, "").trim();
  if (SME_NETWORKS[key]) return SME_NETWORKS[key];
  const n = Number(key);
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : undefined;
}

// ---- Wallet balance (GET /account/balance) with a 60s cache -----------------
let balanceCache: { value: number; at: number } | null = null;
export function smeplugInvalidateBalanceCache(): void {
  balanceCache = null;
}

/** Current SMEPlug wallet balance in NGN, or null when it can't be read. */
export async function smeplugBalance(): Promise<number | null> {
  const now = Date.now();
  if (balanceCache && now - balanceCache.at < 60_000) return balanceCache.value;
  try {
    const data = await smeplugGet("/account/balance");
    const v = Number(data?.data?.balance ?? data?.balance);
    if (Number.isFinite(v)) {
      balanceCache = { value: v, at: now };
      return v;
    }
  } catch { /* fall back to stale cache / null */ }
  return balanceCache?.value ?? null;
}

export function smeplugLowBalanceThreshold(): number {
  const n = Number(process.env.SMEPLUG_LOW_BALANCE_THRESHOLD_NGN || 2000);
  return Number.isFinite(n) && n > 0 ? n : 2000;
}

export async function smeplugIsLowBalance(): Promise<boolean> {
  if (!smeplugConfig().live) return false;
  const b = await smeplugBalance();
  return b !== null && b < smeplugLowBalanceThreshold();
}

// ---- Purchase outcome parsing ----------------------------------------------
export interface SmeOutcome {
  status: "completed" | "failed";
  providerStatus: string;
  providerCode: string;
  message: string;
  /** Exact amount SMEPlug charged our float, when the reply carries it. */
  chargedAmount?: number;
  smeReference?: string;
  raw: any;
}

function smeCharged(data: any): number | undefined {
  const scope = data?.data && typeof data.data === "object" ? data.data : data;
  for (const src of [scope, data]) {
    if (!src || typeof src !== "object") continue;
    for (const k of ["amount_charged", "amountCharged", "price_charged", "cost", "price", "amount"]) {
      const v = Number(src[k]);
      if (Number.isFinite(v) && v > 0) return v;
    }
  }
  return undefined;
}

export function smeStatusOf(data: any): "completed" | "failed" | "pending" {
  const cur = String(data?.data?.current_status || data?.current_status || data?.data?.status || "")
    .toLowerCase()
    .trim();
  if (cur) {
    if (["successful", "success", "delivered", "completed", "complete"].includes(cur)) return "completed";
    if (["failed", "failure", "error", "declined", "cancelled", "canceled"].includes(cur)) return "failed";
    if (["pending", "processing", "queued", "initiated"].includes(cur)) return "pending";
  }
  if (data?.status === true || data?.status === "true") return "completed";
  return "failed";
}

function smeOutcome(data: any): SmeOutcome {
  const status = smeStatusOf(data);
  if (status === "completed") smeplugInvalidateBalanceCache();
  return {
    // A still-processing reply is reported as completed=False here; callers
    // treat non-completed as "try next supplier". (Timeouts, by contrast,
    // throw and are handled as unknown by the caller.)
    status: status === "completed" ? "completed" : "failed",
    providerStatus: String(data?.data?.current_status || data?.msg || data?.message || ""),
    providerCode: status === "completed" ? "000" : "SME_ERROR",
    message: String(data?.data?.msg || data?.msg || data?.message || (status === "completed" ? "Delivered successfully" : "SMEPlug purchase failed")),
    chargedAmount: smeCharged(data),
    smeReference: data?.data?.reference ? String(data.data.reference) : undefined,
    raw: data,
  };
}

/** Airtime via SMEPlug POST /airtime/purchase. */
export async function smeVendAirtime(input: {
  phone: string;
  network: string; // our serviceID, e.g. "mtn"
  amount: number;
  customerReference: string;
}): Promise<SmeOutcome> {
  const networkId = smeNetworkId(input.network);
  if (!networkId) throw new Error(`SMEPlug: unknown network ${input.network}`);
  const data = await smeplugPost("/airtime/purchase", {
    network_id: networkId,
    phone: input.phone,
    amount: Number(input.amount),
    customer_reference: input.customerReference,
  });
  return smeOutcome(data);
}

/** Data via SMEPlug POST /data/purchase (plan resolved by smeMatchDataPlan). */
export async function smeVendData(input: {
  phone: string;
  network: string; // our serviceID, e.g. "mtn-data"
  planId: number;
  customerReference: string;
}): Promise<SmeOutcome> {
  const networkId = smeNetworkId(input.network);
  if (!networkId) throw new Error(`SMEPlug: unknown network ${input.network}`);
  const data = await smeplugPost("/data/purchase", {
    network_id: networkId,
    plan_id: Number(input.planId),
    phone: input.phone,
    customer_reference: input.customerReference,
  });
  return smeOutcome(data);
}

// ---- Data plan catalogue + matching -----------------------------------------
export interface SmeDataPlan {
  planId: number;
  name: string;
  cost: number;
  dispenseMethod: string;
}

let plansCache: { at: number; byNetwork: Map<number, SmeDataPlan[]> } | null = null;

/** Last /data/plans fetch outcome (admin health diagnostics; no secrets). */
export interface SmePlansDiagnostic {
  at: number;
  ok: boolean;
  status: unknown;
  msg: string;
  dataType: string;
  counts: Record<string, number>;
  sampleKeys: string[];
}
let plansDiag: SmePlansDiagnostic | null = null;
export function smeplugPlansDiagnostic(): SmePlansDiagnostic | null {
  return plansDiag;
}

/** Per-network usable plan counts (admin health; null when fetch fails). */
export async function smeplugPlanCounts(): Promise<Record<number, number> | null> {
  try {
    const m = await smeFetchPlans();
    return Object.fromEntries([...m.entries()].map(([k, v]) => [k, v.length]));
  } catch {
    return null;
  }
}

function parseSizeMB(name: string): number | null {
  // NB: do NOT strip spaces first — VTpass names like "N1000 1.5GB - 30 days"
  // would merge the price into the size ("10001.5GB"). Searching for
  // number+\s*unit finds the real "1.5GB" after the price fails to match.
  const m = String(name || "").toUpperCase().match(/(\d+(?:\.\d+)?)\s*(GB|MB)\b/);
  if (!m) return null;
  const v = parseFloat(m[1]);
  return m[2] === "GB" ? Math.round(v * 1024) : Math.round(v);
}

async function smeFetchPlans(): Promise<Map<number, SmeDataPlan[]>> {
  const now = Date.now();
  if (plansCache && now - plansCache.at < 300_000) return plansCache.byNetwork;
  let json: any;
  try {
    json = await smeplugGet("/data/plans");
  } catch (e: any) {
    plansDiag = { at: Date.now(), ok: false, status: e?.status ?? null, msg: String(e?.message || e), dataType: "error", counts: {}, sampleKeys: [] };
    throw e;
  }
  const byNetwork = new Map<number, SmeDataPlan[]>();
  const data = json?.data;
  let sampleItem: any = null;
  const add = (netId: number, item: any) => {
    if (!sampleItem && item && typeof item === "object") sampleItem = item;
    const planId = Number(item?.id ?? item?.plan_id ?? item?.planId);
    const cost = Number(item?.price ?? item?.amount ?? item?.cost ?? item?.plan_price);
    if (!planId || !Number.isFinite(cost) || cost <= 0) return;
    const list = byNetwork.get(netId) || [];
    list.push({
      planId,
      name: String(item?.name || item?.plan_name || item?.planName || item?.title || ""),
      cost: Math.round(cost),
      dispenseMethod: String(item?.dispense_method || item?.dispenseMethod || item?.method || "").toUpperCase().trim(),
    });
    byNetwork.set(netId, list);
  };
  if (Array.isArray(data)) {
    for (const item of data) {
      const netId = smeNetworkId(String(item?.network || "")) || Number(item?.network_id) || smeNetworkId(String(item?.network_name || ""));
      if (netId) add(netId, item);
    }
  } else if (data && typeof data === "object") {
    for (const [k, plans] of Object.entries<any>(data)) {
      if (Array.isArray(plans)) {
        const nid = Number(k) || smeNetworkId(k) || 0;
        if (nid) for (const item of plans) add(nid, item);
      }
    }
  }
  const counts: Record<string, number> = {};
  let total = 0;
  for (const [k, v] of byNetwork.entries()) { counts[String(k)] = v.length; total += v.length; }
  plansDiag = {
    at: Date.now(),
    ok: total > 0,
    status: json?.status ?? null,
    msg: String(json?.msg || json?.message || ""),
    dataType: Array.isArray(data) ? "array" : data === null ? "null" : typeof data,
    counts,
    sampleKeys: sampleItem ? Object.keys(sampleItem) : [],
  };
  if (!total) console.error("[smeplug] /data/plans yielded no usable plans:", JSON.stringify(plansDiag));
  plansCache = { at: now, byNetwork };
  return byNetwork;
}

/**
 * Find the best SMEPlug WALLET-dispense data plan for a VTpass/MZ plan name
 * (same network + size). WALLET plans dispense from the SMEPlug wallet
 * balance — SIM/device plans need our own SIMs on their platform and are
 * skipped. Returns null when nothing suitable is available.
 */
export async function smeMatchDataPlan(
  serviceID: string,
  planName?: string
): Promise<SmeDataPlan | null> {
  if (!smeplugConfig().live || !planName) return null;
  const netId = smeNetworkId(serviceID);
  if (!netId) return null;
  const targetMB = parseSizeMB(planName);
  if (!targetMB) return null;
  let plans: SmeDataPlan[];
  try {
    plans = (await smeFetchPlans()).get(netId) || [];
  } catch {
    return null;
  }
  const wantsWeekly = /7\s*day|week/i.test(planName);
  const wantsMonthly = /30\s*day|month/i.test(planName);
  const scorePool = (walletOnly: boolean) =>
    plans
      .map((p) => {
        const mb = parseSizeMB(p.name);
        if (!mb) return null;
        if (Math.abs(mb - targetMB) > Math.max(64, targetMB * 0.08)) return null;
        if (walletOnly && p.dispenseMethod && p.dispenseMethod !== "WALLET") return null;
        if (/social|facebook|whatsapp|tiktok|youtube|night|ayoba|broadband|fibrex/i.test(p.name)) return null;
        let score = 0;
        if (wantsWeekly && /week|7\s*day/i.test(p.name)) score += 5;
        if (wantsMonthly && /month|30\s*day/i.test(p.name)) score += 5;
        if (/sme|share|awoof/i.test(p.name)) score += 2;
        return { plan: p, score };
      })
      .filter((x): x is { plan: SmeDataPlan; score: number } => !!x)
      .sort((a, b) => b.score - a.score || a.plan.cost - b.plan.cost);
  // WALLET-dispense plans first; if none match (method labelling changed),
  // fall back to any-method — vend failure still refunds safely.
  const scored = scorePool(true);
  const pool = scored.length ? scored : scorePool(false);
  return pool[0]?.plan ?? null;
}

/** WALLET data plans for one network (dashboard catalogue), cheapest first. */
export async function smeListDataPlans(serviceID: string): Promise<SmeDataPlan[]> {
  if (!smeplugConfig().live) return [];
  const netId = smeNetworkId(serviceID);
  if (!netId) return [];
  let plans: SmeDataPlan[];
  try {
    plans = (await smeFetchPlans()).get(netId) || [];
  } catch {
    return [];
  }
  const junk = /social|facebook|whatsapp|tiktok|youtube|night|ayoba|broadband|fibrex/i;
  const wallet = plans.filter((p) => (!p.dispenseMethod || p.dispenseMethod === "WALLET") && !junk.test(p.name));
  // Fallback: if SMEPlug labels its wallet-funded plans differently (or with
  // no method at all), an empty WALLET pool must not blank the catalogue —
  // sell from the full junk-filtered pool; a bad vend still fails+refunds.
  const pool = wallet.length ? wallet : plans.filter((p) => !junk.test(p.name));
  return pool.sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
}

/** One SMEPlug plan by numeric id (server-side price re-resolution). */
export async function smeGetDataPlanById(serviceID: string, planId: number): Promise<SmeDataPlan | null> {
  if (!smeplugConfig().live || !planId) return null;
  const netId = smeNetworkId(serviceID);
  if (!netId) return null;
  try {
    const plans = (await smeFetchPlans()).get(netId) || [];
    return plans.find((p) => p.planId === planId) || null;
  } catch {
    return null;
  }
}

// ---- Status requery (webhook verification + cron backstop) ------------------
/**
 * Look up a purchase by our customer_reference. Returns a definitive
 * completed/failed only when SMEPlug says so explicitly; anything else
 * (not found, errors, processing) is "pending" (unknown) so callers never
 * refund a possibly-delivered purchase on a guess.
 */
export async function smeRequery(customerReference: string): Promise<{
  status: "completed" | "failed" | "pending";
  message: string;
  raw: any;
}> {
  if (!smeplugConfig().live) return { status: "pending", message: "SMEPlug not configured", raw: null };
  try {
    const qs = new URLSearchParams({
      customer_reference: customerReference,
      reference: customerReference,
    });
    const data = await smeplugRequest(`/transactions/requery?${qs.toString()}`, { timeoutMs: 15000 });
    const st = smeStatusOf(data);
    const msg = String(data?.data?.msg || data?.msg || data?.message || "");
    if (/not found|no transaction|invalid/i.test(msg) && st !== "completed") {
      return { status: "pending", message: msg || "SMEPlug has no record yet", raw: data };
    }
    return { status: st, message: msg, raw: data };
  } catch (e: any) {
    return { status: "pending", message: String(e?.message || e), raw: e?.data ?? null };
  }
}
