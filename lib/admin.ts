// Admin authorisation (SERVER ONLY) — RBAC edition.
//
// Who can administer OnePlug:
//  1. ADMIN_EMAILS env (comma separated; built-in fallback = site owner)
//     → role super_admin unless the DB roster overrides the role.
//  2. DB roster in app_settings["admin_accounts"] [{email, role, disabled}]
//     → managed from Security & Admins; a roster entry can also DISABLE an
//     env admin. Roles: super_admin | admin | finance | support.
//
// Every /api/admin/* route MUST call requireAdmin() (or requireRole())
// first — the panel UI is only a convenience; this server check (plus the
// optional IP allowlist and TOTP second factor, when enrolled) is the
// actual security boundary.
import type { User } from "@supabase/supabase-js";
import { getUserFromRequest, supabaseAdmin } from "./supabase";
import { getRawSetting } from "./settings";
import {
  checkAdminIp,
  isProtectionEnabled,
  logIpAccess,
  requestRoute,
  trustedClientIp,
  breakGlassEmails,
  IP_BLOCKED_MESSAGE,
} from "./admin-ip";

export { clientIp, trustedClientIp } from "./admin-ip";

const FALLBACK_ADMIN_EMAILS = ["akinolaayomide311@gmail.com", "mide.akinolaa@gmail.com"];

export function adminEmails(): string[] {
  const fromEnv = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return fromEnv.length ? fromEnv : FALLBACK_ADMIN_EMAILS;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return adminEmails().includes(email.toLowerCase());
}

export type AdminRole = "super_admin" | "admin" | "finance" | "support";
export const ADMIN_ROLES: AdminRole[] = ["super_admin", "admin", "finance", "support"];

export interface AdminAccount {
  email: string;
  role: AdminRole;
  disabled: boolean;
  source: "env" | "roster";
}

/** Raw DB roster (app_settings admin_accounts), validated. */
export async function getRoster(): Promise<AdminAccount[]> {
  const raw = await getRawSetting("admin_accounts");
  if (!Array.isArray(raw)) return [];
  const out: AdminAccount[] = [];
  for (const r of raw) {
    if (!r || typeof r.email !== "string") continue;
    const email = r.email.trim().toLowerCase();
    if (!email || !email.includes("@")) continue;
    out.push({
      email,
      role: ADMIN_ROLES.includes(r.role) ? r.role : "admin",
      disabled: r.disabled === true,
      source: "roster",
    });
  }
  return out.slice(0, 100);
}

/** Effective account for an email, or null when not an admin / disabled. */
export async function resolveAdmin(email: string | null | undefined): Promise<AdminAccount | null> {
  if (!email) return null;
  const e = email.toLowerCase();
  const roster = await getRoster();
  const entry = roster.find((a) => a.email === e);
  if (entry?.disabled) return null;
  if (adminEmails().includes(e)) {
    return { email: e, role: entry?.role ?? "super_admin", disabled: false, source: "env" };
  }
  if (entry) return { email: e, role: entry.role, disabled: false, source: "roster" };
  return null;
}

/** Full effective list for the Security UI (env + roster, incl. disabled). */
export async function effectiveAdmins(): Promise<AdminAccount[]> {
  const roster = await getRoster();
  const byEmail = new Map<string, AdminAccount>();
  for (const email of adminEmails()) {
    const entry = roster.find((a) => a.email === email);
    byEmail.set(email, {
      email,
      role: entry?.role ?? "super_admin",
      disabled: entry?.disabled ?? false,
      source: "env",
    });
  }
  for (const r of roster) {
    if (!byEmail.has(r.email)) byEmail.set(r.email, { ...r, source: "roster" });
  }
  return [...byEmail.values()];
}

function twoFactorBypassEmails(): string[] {
  return (process.env.TWO_FACTOR_BYPASS_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * When the admin has enrolled a TOTP factor, their access token must carry
 * the "aal2" assurance level (i.e. the login page completed the TOTP
 * challenge). The token itself was already signature-verified by
 * getUserFromRequest, so decoding its payload claim here is safe.
 * TWO_FACTOR_BYPASS_EMAILS is the break-glass escape hatch.
 */
export async function passesTwoFactor(req: Request, user: User): Promise<boolean> {
  const email = (user.email || "").toLowerCase();
  if (twoFactorBypassEmails().includes(email)) return true;
  const admin = supabaseAdmin();
  // Fail CLOSED: if the MFA state cannot be checked, an enrolled admin
  // must not silently pass with a password-only (aal1) token. Break-glass:
  // TWO_FACTOR_BYPASS_EMAILS env (owner-controlled, server-side only).
  if (!admin) { console.error("[admin] 2FA check unavailable (no admin client) — denying"); return false; }
  try {
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: user.id });
    if (error) { console.error("[admin] 2FA factor lookup failed — denying:", error.message); return false; }
    const factors = data?.factors ?? [];
    if (!factors.length) return true;
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return payload?.aal === "aal2";
  } catch (e) {
    console.error("[admin] 2FA check threw — denying:", e);
    return false;
  }
}

export type AdminCheck =
  | { ok: true; user: User; email: string; role: AdminRole; clientIp: string | null; ipViaBreakGlass?: boolean }
  | { ok: false; status: 401 | 403; error: string; ip?: string | null; referenceId?: string; ipBlocked?: boolean };

/**
 * The one server-side admin gate. Enforcement order:
 *   identify user → verify admin role → trusted client IP → protection
 *   enabled? → active whitelist match? → allow/reject → log attempt →
 *   two-factor (when enrolled).
 * IP-blocked responses carry the detected IP + a reference ID (the access
 * log row's correlation id) and never leak configuration details.
 * Emergency recovery: a super_admin listed in ADMIN_IP_BREAKGLASS_EMAILS
 * who also passes two-factor may proceed from an unapproved IP so they can
 * approve their new IP through the audited recovery action — there is no
 * public bypass URL, and every such pass is logged.
 */
export async function requireAdmin(req: Request): Promise<AdminCheck> {
  const route = requestRoute(req);
  const userAgent = req.headers.get("user-agent");
  const detectedIp = trustedClientIp(req);
  const user = await getUserFromRequest(req);
  if (!user) {
    if (await isProtectionEnabled()) {
      await logIpAccess({ ip: detectedIp, userId: null, route, status: "blocked", reason: "unauthenticated", userAgent });
    }
    return { ok: false, status: 401, error: "You must be logged in" };
  }
  const acct = await resolveAdmin(user.email);
  if (!acct) {
    if (await isProtectionEnabled()) {
      await logIpAccess({ ip: detectedIp, userId: user.id, route, status: "blocked", reason: "not_admin", userAgent });
    }
    return { ok: false, status: 403, error: "Admin access only" };
  }

  const ipCheck = await checkAdminIp(req);
  let viaBreakGlass = false;
  let mfaPassed: boolean | null = null;
  if (!ipCheck.allowed) {
    const bgCandidate =
      acct.role === "super_admin" && breakGlassEmails().includes(acct.email);
    if (bgCandidate) {
      mfaPassed = await passesTwoFactor(req, user);
      if (mfaPassed) viaBreakGlass = true;
    }
    if (!viaBreakGlass) {
      const referenceId = crypto.randomUUID();
      await logIpAccess({ ip: ipCheck.clientIp, userId: user.id, route, status: "blocked", reason: ipCheck.reason, userAgent });
      return {
        ok: false,
        status: 403,
        error: IP_BLOCKED_MESSAGE,
        ip: ipCheck.clientIp,
        referenceId,
        ipBlocked: true,
      };
    }
  }
  if (mfaPassed === null) mfaPassed = await passesTwoFactor(req, user);
  if (!mfaPassed) {
    if (ipCheck.enabled) {
      await logIpAccess({ ip: ipCheck.clientIp, userId: user.id, route, status: "blocked", reason: "two_factor_required", userAgent });
    }
    return { ok: false, status: 403, error: "Two-factor verification required" };
  }
  if (ipCheck.enabled) {
    await logIpAccess({
      ip: ipCheck.clientIp,
      userId: user.id,
      route,
      status: "allowed",
      reason: viaBreakGlass ? "break_glass" : ipCheck.reason,
      userAgent,
    });
  }
  return {
    ok: true,
    user,
    email: acct.email,
    role: acct.role,
    clientIp: ipCheck.clientIp,
    ...(viaBreakGlass ? { ipViaBreakGlass: true } : {}),
  };
}

export async function requireRole(req: Request, roles: AdminRole[]): Promise<AdminCheck> {
  const a = await requireAdmin(req);
  if (!a.ok) return a;
  if (!roles.includes(a.role)) {
    return { ok: false, status: 403, error: "Insufficient permissions for this action" };
  }
  return a;
}
