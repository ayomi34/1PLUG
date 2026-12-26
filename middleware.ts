// Edge defense-in-depth gate for the admin surface (Next.js middleware).
//
// The AUTHORITATIVE enforcement is server-side in lib/admin.ts requireAdmin()
// (runs on every /api/admin/* route, identity + role + IP + MFA + logging).
// This middleware adds an early gate for requests that carry no Authorization
// header (page loads, unauthenticated probes): when IP protection is enabled
// and the trusted client IP (Vercel edge header — never client-supplied
// x-forwarded-for claims in production) matches no active whitelist entry,
// the request is rejected before reaching the app.
//
// Token-bearing API requests always pass through to requireAdmin(), which
// re-checks everything including the audited break-glass path — the edge
// cannot verify user/MFA, and must never trap a locked-out owner.
//
// Fail-open ONLY on infrastructure errors here (missing env / REST fetch
// failure): the API layer behind this gate still fails closed when
// protection is enabled. Public customer pages/APIs are untouched.
import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  getTrustedClientIp,
  ipMatchesEntry,
  parseAllowEntry,
  IP_BLOCKED_MESSAGE,
} from "./lib/ip-utils";

const CACHE_MS = 30_000;
let cache: { enabled: boolean; entries: string[]; at: number } | null = null;
const lastLoggedAt = new Map<string, number>();

async function loadPolicy(): Promise<{ enabled: boolean; entries: string[] } | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  try {
    const [settingsRes, listRes] = await Promise.all([
      fetch(`${url}/rest/v1/app_settings?key=eq.security&select=value`, { headers }),
      fetch(`${url}/rest/v1/admin_ip_whitelist?select=ip_address&is_active=eq.true&limit=500`, { headers }),
    ]);
    if (!settingsRes.ok || !listRes.ok) return null;
    const settingsRows = (await settingsRes.json()) as Array<{ value: string }>;
    let raw: any = null;
    try {
      raw = settingsRows[0]?.value ? JSON.parse(settingsRows[0].value) : null;
    } catch {
      raw = null;
    }
    const legacy: string[] = Array.isArray(raw?.ipAllowlist)
      ? raw.ipAllowlist
          .map((x: any) => (typeof x === "string" ? parseAllowEntry(x)?.canonical : null))
          .filter(Boolean)
      : [];
    const enabled =
      raw?.ipProtectionEnabled !== undefined ? raw.ipProtectionEnabled === true : legacy.length > 0;
    const rows = (await listRes.json()) as Array<{ ip_address: string }>;
    const entries = [
      ...new Set([
        ...legacy,
        ...rows
          .map((r) => parseAllowEntry(String(r.ip_address))?.canonical)
          .filter(Boolean) as string[],
      ]),
    ];
    cache = { enabled, entries, at: Date.now() };
    return cache;
  } catch {
    return null;
  }
}

function logBlocked(event: NextFetchEvent, ip: string | null, route: string, userAgent: string | null) {
  const key = `${ip || ""}|${route}`;
  const now = Date.now();
  const last = lastLoggedAt.get(key);
  if (last && now - last < 60_000) return;
  lastLoggedAt.set(key, now);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return;
  event.waitUntil(
    fetch(`${url}/rest/v1/admin_ip_access_logs`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        ip_address: ip,
        user_id: null,
        route: route.slice(0, 300),
        access_status: "blocked",
        reason: "edge_gate",
        user_agent: (userAgent || "").slice(0, 300) || null,
      }),
    }).catch(() => {})
  );
}

export async function middleware(req: NextRequest, event: NextFetchEvent) {
  const { pathname } = req.nextUrl;
  // Login page must load so blocked admins see the notice + recovery path.
  // login-attempt is the public, rate-limited telemetry endpoint.
  if (pathname === "/admin/login" || pathname === "/api/admin/login-attempt") {
    return NextResponse.next();
  }
  // Authenticated API calls are judged by requireAdmin (role + IP + MFA +
  // break-glass). The edge only stops token-less requests early.
  if (pathname.startsWith("/api/") && req.headers.get("authorization")) {
    return NextResponse.next();
  }

  const policy = await loadPolicy();
  if (!policy || !policy.enabled) return NextResponse.next();

  const detected = getTrustedClientIp((n) => req.headers.get(n));
  const ip = detected.ip;
  const allowed = ip ? policy.entries.some((e) => ipMatchesEntry(ip, e)) : false;
  if (allowed) return NextResponse.next();

  const referenceId = crypto.randomUUID();
  logBlocked(event, ip, pathname, req.headers.get("user-agent"));

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: IP_BLOCKED_MESSAGE, ip, referenceId },
      { status: 403 }
    );
  }
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Access denied · 1PLUG Admin</title><style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f8f7;color:#10201a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px}.card{background:#fff;border:1px solid #e3eae6;border-radius:14px;max-width:480px;width:100%;padding:32px;text-align:center}h1{font-size:20px;margin:0 0 10px}p{font-size:14px;line-height:1.6;color:#42564d;margin:6px 0}.mono{font-family:ui-monospace,Menlo,Consolas,monospace;background:#eef4f0;padding:2px 7px;border-radius:6px}small{color:#71857b;font-size:12px}</style></head><body><div class="card"><h1>Access denied</h1><p>${IP_BLOCKED_MESSAGE}</p><p>Your IP address: <span class="mono">${ip || "could not be detected"}</span></p><p><small>Reference ID: ${referenceId}</small></p><p><small>If your approved IP has changed, a Super Admin on an approved IP can approve the new address in Admin → Security → IP Access Control. There is no public bypass.</small></p></div></body></html>`;
  return new NextResponse(html, {
    status: 403,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
