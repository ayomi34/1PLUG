// SERVER ONLY — admin IP whitelisting: DB-backed allowlist, trusted client-IP
// detection, access logging, and the audited break-glass recovery path.
//
// Enforcement order (see requireAdmin in lib/admin.ts):
//   identify user → verify admin role → trusted client IP → protection
//   enabled? → active whitelist match? → allow/reject → log attempt.
//
// The whitelist lives in `admin_ip_whitelist` (service-role only, RLS with no
// client policies). Legacy string allowlists from app_settings["security"]
// (ipAllowlist) are still honoured and merged in, so enabling protection can
// never silently drop an existing entry. Protection on/off + the legacy list
// live in app_settings["security"]:
//   { ipProtectionEnabled: boolean, ipAllowlist: string[] (legacy) }
import { supabaseAdmin } from "./supabase";
import { getSecuritySettings } from "./settings";
import {
  getTrustedClientIp,
  ipMatchesEntry,
  normalizeIp,
  parseAllowEntry,
  IP_BLOCKED_MESSAGE,
} from "./ip-utils";

export { IP_BLOCKED_MESSAGE };
export { normalizeIp, parseAllowEntry, ipMatchesEntry };

export interface IpWhitelistEntry {
  id: string;
  ipAddress: string;
  label: string;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  source: "db" | "legacy";
}

/** Trusted public IP for this request (normalised), or null when undetectable. */
export function trustedClientIp(req: Request): string | null {
  return getTrustedClientIp((n) => req.headers.get(n)).ip;
}

/** Back-compat name used across the codebase. */
export function clientIp(req: Request): string {
  return trustedClientIp(req) || "unknown";
}

export function breakGlassEmails(): string[] {
  return (process.env.ADMIN_IP_BREAKGLASS_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/* --------------------------------------------------------------- whitelist */

const CACHE_MS = 15_000;
let cache: { entries: IpWhitelistEntry[]; at: number } | null = null;

export function invalidateIpWhitelistCache() {
  cache = null;
}

/** All whitelist entries (DB rows + legacy settings entries, de-duplicated). */
export async function getIpWhitelist(): Promise<IpWhitelistEntry[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.entries;
  const entries: IpWhitelistEntry[] = [];
  const seen = new Set<string>();

  const admin = supabaseAdmin();
  if (admin) {
    try {
      const { data, error } = await admin
        .from("admin_ip_whitelist")
        .select("id,ip_address,label,is_active,created_by,created_at,updated_at")
        .order("created_at", { ascending: true })
        .limit(500);
      if (error) console.error("[admin-ip] whitelist read failed:", error.message);
      for (const r of data || []) {
        const canonical = parseAllowEntry(String(r.ip_address))?.canonical || String(r.ip_address);
        if (seen.has(canonical)) continue;
        seen.add(canonical);
        entries.push({
          id: r.id,
          ipAddress: canonical,
          label: r.label || "",
          isActive: r.is_active !== false,
          createdBy: r.created_by || null,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          source: "db",
        });
      }
    } catch (e) {
      console.error("[admin-ip] whitelist read threw:", e);
    }
  }

  // Legacy settings entries (pre-DB allowlist) — merged so nothing is lost.
  try {
    const sec = await getSecuritySettings();
    for (const raw of sec.ipAllowlist) {
      const canonical = parseAllowEntry(raw)?.canonical;
      if (!canonical || seen.has(canonical)) continue;
      seen.add(canonical);
      entries.push({
        id: `legacy:${canonical}`,
        ipAddress: canonical,
        label: "Legacy allowlist",
        isActive: true,
        createdBy: null,
        createdAt: new Date(0).toISOString(),
        updatedAt: new Date(0).toISOString(),
        source: "legacy",
      });
    }
  } catch {
    /* settings unavailable — DB entries still apply */
  }

  entries.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  cache = { entries, at: Date.now() };
  return entries;
}

export async function isProtectionEnabled(): Promise<boolean> {
  const sec = await getSecuritySettings();
  return sec.ipProtectionEnabled === true;
}

/** Does any ACTIVE entry match this IP? Returns the matching entry or null. */
export function findMatchingEntry(entries: IpWhitelistEntry[], ip: string | null): IpWhitelistEntry | null {
  if (!ip) return null;
  return entries.find((e) => e.isActive && ipMatchesEntry(ip, e.ipAddress)) || null;
}

/* ------------------------------------------------------------------ checks */

export interface IpCheckResult {
  allowed: boolean;
  reason: string;
  clientIp: string | null;
  ipSource: string;
  matchedEntryId: string | null;
  enabled: boolean;
}

export interface IpCheckOpts {
  /** Super-admin break-glass (env-listed + MFA-verified) may pass when blocked. */
  breakGlass?: boolean;
}

/**
 * Full IP gate decision. When protection is OFF everything is allowed
 * (reason "disabled"). When ON and the table cannot be read, fail CLOSED
 * (break-glass still applies) — a silent fail-open would defeat the feature.
 */
export async function checkAdminIp(req: Request, opts: IpCheckOpts = {}): Promise<IpCheckResult> {
  const detected = getTrustedClientIp((n) => req.headers.get(n));
  const ip = detected.ip;
  const enabled = await isProtectionEnabled();
  if (!enabled) {
    return { allowed: true, reason: "disabled", clientIp: ip, ipSource: detected.source, matchedEntryId: null, enabled: false };
  }
  const entries = await getIpWhitelist();
  const match = findMatchingEntry(entries, ip);
  if (match) {
    return { allowed: true, reason: "whitelisted", clientIp: ip, ipSource: detected.source, matchedEntryId: match.id, enabled: true };
  }
  if (opts.breakGlass) {
    return { allowed: true, reason: "break_glass", clientIp: ip, ipSource: detected.source, matchedEntryId: null, enabled: true };
  }
  return {
    allowed: false,
    reason: ip ? "ip_not_whitelisted" : "ip_undetectable",
    clientIp: ip,
    ipSource: detected.source,
    matchedEntryId: null,
    enabled: true,
  };
}

/* ----------------------------------------------------------------- logging */

// Allowed attempts are logged at most once per (user, ip, route) per 5 min
// and blocked attempts at most once per (user, ip, route) per 60s, so a busy
// panel does not flood the audit table while bursts stay visible.
const LOG_MIN_GAP_MS = 5 * 60_000;
const BLOCK_MIN_GAP_MS = 60_000;
const lastLogAt = new Map<string, number>();

export interface IpAccessLogInput {
  ip: string | null;
  userId: string | null;
  route: string;
  status: "allowed" | "blocked";
  reason: string;
  userAgent?: string | null;
}

export async function logIpAccess(input: IpAccessLogInput): Promise<void> {
  try {
    const key = `${input.status}|${input.userId || ""}|${input.ip || ""}|${input.route}`;
    const now = Date.now();
    const gap = input.status === "allowed" ? LOG_MIN_GAP_MS : BLOCK_MIN_GAP_MS;
    const last = lastLogAt.get(key);
    if (last && now - last < gap) return;
    lastLogAt.set(key, now);
    if (lastLogAt.size > 5000) lastLogAt.clear();
    const admin = supabaseAdmin();
    if (!admin) return;
    await admin
      .from("admin_ip_access_logs")
      .insert({
        ip_address: input.ip && normalizeIp(input.ip) ? input.ip : null,
        user_id: input.userId,
        route: (input.route || "").slice(0, 300),
        access_status: input.status,
        reason: input.reason.slice(0, 200),
        user_agent: (input.userAgent || "").slice(0, 300) || null,
      })
      .then(undefined, () => {});
  } catch {
    /* logging must never break the request */
  }
}

export function requestRoute(req: Request): string {
  try {
    return new URL(req.url).pathname;
  } catch {
    return req.url || "";
  }
}
