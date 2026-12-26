// Pure IP helpers (no Node/Supabase imports — safe for Edge middleware).
//
// Trusted client-IP detection:
//  1. `x-vercel-forwarded-for` — set/overwritten by the Vercel edge for the
//     real connecting client. A client cannot forge it on Vercel.
//  2. On Vercel (`VERCEL` env present): `x-real-ip` (also set by Vercel edge).
//  3. `cf-connecting-ip` when TRUST_CLOUDFLARE=1 (Cloudflare overwrites it).
//  4. Custom trusted proxy: TRUST_PROXY=1 → LAST entry of x-forwarded-for
//     (appended by the nearest trusted proxy; earlier entries are client-
//     supplied and ignored).
//  5. Local development fallback (NODE_ENV !== "production"): first
//     x-forwarded-for / x-real-ip — lets QA simulate proxy IPs locally.
// On production Vercel, spoofed x-forwarded-for / x-real-ip values sent by a
// client are never preferred over the edge-set headers above.

export const IP_BLOCKED_MESSAGE =
  "Access denied. Your IP address is not authorized to access this administrative resource.";

export type HeaderGetter = (name: string) => string | null;

function stripWrapper(v: string): string {
  let s = v.trim().toLowerCase();
  if (s.startsWith("[") && s.includes("]")) s = s.slice(1, s.indexOf("]")); // [::1]:3000
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(s)) s = s.split(":")[0]; // 1.2.3.4:1234
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  if (s.startsWith("::ffff:")) {
    const rest = s.slice(7);
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(rest)) s = rest; // IPv4-mapped → IPv4
  }
  return s;
}

/** Parse an IPv4 string to a BigInt, or null when invalid. */
export function parseIpv4(s: string): bigint | null {
  const parts = s.split(".");
  if (parts.length !== 4) return null;
  let n = BigInt(0);
  for (const p of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = (n << BigInt(8)) | BigInt(v);
  }
  return n;
}

/** Parse an IPv6 string (full or ::-compressed, optional embedded IPv4) to a BigInt, or null. */
export function parseIpv6(s: string): bigint | null {
  if (!s.includes(":")) return null;
  let rest = s;
  // Embedded IPv4 tail (::ffff:1.2.3.4 style without the mapped prefix handled earlier)
  const v4tail = rest.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4tail) {
    const v4 = parseIpv4(v4tail[1]);
    if (v4 === null) return null;
    const hi = (v4 >> BigInt(16)).toString(16);
    const lo = (v4 & BigInt(65535)).toString(16);
    rest = rest.slice(0, rest.length - v4tail[1].length) + hi + ":" + lo;
  }
  const halves = rest.split("::");
  if (halves.length > 2) return null;
  // A lone leading/trailing single colon (e.g. "2001:db8:::1", ":2001:db8::1")
  // is malformed — reject instead of silently dropping the empty group.
  for (const h of halves) if (h && (h.startsWith(":") || h.endsWith(":"))) return null;
  if (halves.length === 1 && (rest.startsWith(":") || rest.endsWith(":"))) return null;
  const group = (g: string): number | null => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : null);
  const head = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":").filter(Boolean) : [];
  if (halves.length === 1 && head.length !== 8) return null;
  if (halves.length === 2 && head.length + tail.length > 7) return null;
  const groups: number[] = [];
  for (const g of [...head, ...tail]) {
    const v = group(g);
    if (v === null) return null;
    groups.push(v);
  }
  while (groups.length < 8) groups.splice(head.length, 0, 0);
  if (groups.length !== 8) return null;
  let n = BigInt(0);
  for (const g of groups) n = (n << BigInt(16)) | BigInt(g);
  return n;
}

/** Canonicalise a single IP (v4 or v6). Returns null when invalid. */
export function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = stripWrapper(String(raw));
  if (!s) return null;
  if (s.includes(":")) {
    const v = parseIpv6(s);
    if (v === null) return null;
    // Canonical compressed form via ABF: explode then re-compress longest zero run.
    const groups: number[] = [];
    let t = v;
    for (let i = 0; i < 8; i++) { groups.unshift(Number(t & BigInt(65535))); t >>= BigInt(16); }
    let bestStart = -1, bestLen = 0, curStart = -1, curLen = 0;
    groups.forEach((g, i) => {
      if (g === 0) { if (curStart < 0) { curStart = i; curLen = 1; } else curLen++; if (curLen > bestLen) { bestLen = curLen; bestStart = curStart; } }
      else { curStart = -1; curLen = 0; }
    });
    const hex = groups.map((g) => g.toString(16));
    if (bestLen < 2) return hex.join(":");
    const left = hex.slice(0, bestStart).join(":");
    const right = hex.slice(bestStart + bestLen).join(":");
    return left + "::" + right;
  }
  const v = parseIpv4(s);
  if (v === null) return null;
  return s.split(".").map((p) => String(Number(p))).join(".");
}

export interface ParsedAllowEntry {
  /** Canonical "ip" or "ip/prefix" string suitable for the inet column. */
  canonical: string;
  version: 4 | 6;
  network: bigint;
  prefix: number;
  bits: number;
}

/**
 * Validate + canonicalise a whitelist entry: a single IP or CIDR range
 * (IPv4 or IPv6). Rejects nonsense, /0 (allow-everyone), and non-canonical
 * networks are masked down to their network address.
 */
export function parseAllowEntry(raw: string | null | undefined): ParsedAllowEntry | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s || s.length > 64) return null;
  const [ipPart, prefixPart, ...extra] = s.split("/");
  if (extra.length) return null;
  const ip = normalizeIp(ipPart);
  if (!ip) return null;
  const isV6 = ip.includes(":");
  const bits = isV6 ? 128 : 32;
  let prefix = bits;
  if (prefixPart !== undefined) {
    if (!/^\d{1,3}$/.test(prefixPart.trim())) return null;
    prefix = Number(prefixPart.trim());
    if (!Number.isInteger(prefix) || prefix < 1 || prefix > bits) return null; // /0 = allow everyone: refused
  }
  const value = isV6 ? parseIpv6(ip) : parseIpv4(ip);
  if (value === null) return null;
  const mask = prefix === 0 ? BigInt(0) : (~BigInt(0) << BigInt(bits - prefix)) & ((BigInt(1) << BigInt(bits)) - BigInt(1));
  const network = value & mask;
  // Render the masked network back to canonical text.
  let netText: string;
  if (isV6) {
    const groups: number[] = [];
    let t = network;
    for (let i = 0; i < 8; i++) { groups.unshift(Number(t & BigInt(65535))); t >>= BigInt(16); }
    let bestStart = -1, bestLen = 0, curStart = -1, curLen = 0;
    groups.forEach((g, i) => {
      if (g === 0) { if (curStart < 0) { curStart = i; curLen = 1; } else curLen++; if (curLen > bestLen) { bestLen = curLen; bestStart = curStart; } }
      else { curStart = -1; curLen = 0; }
    });
    const hex = groups.map((g) => g.toString(16));
    netText = bestLen < 2 ? hex.join(":") : hex.slice(0, bestStart).join(":") + "::" + hex.slice(bestStart + bestLen).join(":");
  } else {
    netText = [24, 16, 8, 0].map((sh) => String(Number((network >> BigInt(sh)) & BigInt(255)))).join(".");
  }
  return {
    canonical: prefix === bits ? netText : `${netText}/${prefix}`,
    version: isV6 ? 6 : 4,
    network,
    prefix,
    bits,
  };
}

/** True when the (already normalised) client IP falls inside the entry. */
export function ipMatchesEntry(clientIp: string, entry: string): boolean {
  const p = parseAllowEntry(entry);
  if (!p) return false;
  const isV6 = clientIp.includes(":");
  if ((p.version === 6) !== isV6) return false;
  const v = isV6 ? parseIpv6(clientIp) : parseIpv4(clientIp);
  if (v === null) return false;
  const mask = (BigInt(1) << BigInt(p.bits)) - BigInt(1);
  const m = (~BigInt(0) << BigInt(p.bits - p.prefix)) & mask;
  return (v & m) === (p.network & m);
}

export interface TrustedIpResult {
  ip: string | null; // normalised, or null when undetectable (fail closed)
  source: string;
}

/**
 * Detect the real client IP from headers without trusting arbitrary
 * client-supplied values in production. See file header for the chain.
 */
export function getTrustedClientIp(
  get: HeaderGetter,
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>
): TrustedIpResult {
  const firstOf = (h: string | null) => (h ? h.split(",")[0]?.trim() || null : null);
  const lastOf = (h: string | null) => {
    if (!h) return null;
    const parts = h.split(",").map((x) => x.trim()).filter(Boolean);
    return parts.length ? parts[parts.length - 1] : null;
  };
  const done = (raw: string | null, source: string): TrustedIpResult => ({
    ip: raw ? normalizeIp(raw) : null,
    source,
  });

  // 1) Vercel edge header (overwritten by Vercel; cannot be forged by clients).
  const vercel = firstOf(get("x-vercel-forwarded-for"));
  if (vercel) return done(vercel, "vercel-edge");

  const onVercel = !!env.VERCEL;
  if (onVercel) {
    const real = firstOf(get("x-real-ip"));
    if (real) return done(real, "vercel-real-ip");
    // On Vercel with neither edge header, do not trust x-forwarded-for claims.
    return { ip: null, source: "unknown-on-vercel" };
  }

  // 2) Cloudflare (only when explicitly trusted).
  if (env.TRUST_CLOUDFLARE === "1") {
    const cf = firstOf(get("cf-connecting-ip"));
    if (cf) return done(cf, "cloudflare");
  }

  // 3) Single custom trusted proxy in front of the app.
  if (env.TRUST_PROXY === "1") {
    const last = lastOf(get("x-forwarded-for"));
    if (last) return done(last, "trusted-proxy");
  }

  // 4) Local development fallback so QA can simulate client IPs.
  if (env.NODE_ENV !== "production") {
    const local = firstOf(get("x-forwarded-for")) || firstOf(get("x-real-ip"));
    if (local) return done(local, "dev-fallback");
    return { ip: null, source: "dev-none" };
  }

  // Production, no trusted proxy configured: refuse to guess.
  return { ip: null, source: "untrusted" };
}
