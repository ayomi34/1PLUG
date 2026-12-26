// GET  /api/admin/security — admins (role/2FA/disabled), login history,
// audit log, computed alerts, current IP. (Super Admin / Admin / Support)
// POST /api/admin/security {action:"reset2fa", email} — delete a user's TOTP
// factors via the service role (break-glass for lost authenticators).
// Super Admin only.
import { NextResponse } from "next/server";
import { requireRole, effectiveAdmins, clientIp } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { getSecuritySettings, writeAudit } from "@/lib/settings";
import { isProtectionEnabled } from "@/lib/admin-ip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireRole(req, ["super_admin", "admin", "support"]);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const effective = await effectiveAdmins();
  const sec = await getSecuritySettings();

  // Auth users: id + enrolled TOTP factors per email.
  const byEmail = new Map<string, { id: string; twoFactor: boolean; lastSignIn: string | null }>();
  try {
    const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 500 });
    for (const u of data?.users || []) {
      if (!u.email) continue;
      byEmail.set(u.email.toLowerCase(), {
        id: u.id,
        twoFactor: (u.factors || []).length > 0,
        lastSignIn: u.last_sign_in_at || null,
      });
    }
  } catch {
    /* list unavailable — panel still renders roster data */
  }

  const admins = await Promise.all(
    effective.map(async (a) => {
      const u = byEmail.get(a.email);
      // listUsers doesn't reliably embed factors — ask the MFA admin API.
      let twoFactor = u?.twoFactor ?? false;
      if (u?.id) {
        try {
          const { data: facs } = await admin.auth.admin.mfa.listFactors({ userId: u.id });
          twoFactor = (facs?.factors || []).length > 0;
        } catch {
          /* keep listUsers value */
        }
      }
      return {
        email: a.email,
        role: a.role,
        disabled: a.disabled,
        source: a.source,
        userId: u?.id || null,
        twoFactor,
        lastSignIn: u?.lastSignIn ?? null,
      };
    })
  );

  const [{ data: attempts }, { data: audit }, failedCount] = await Promise.all([
    admin.from("admin_login_attempts").select("email,success,ip,created_at").order("created_at", { ascending: false }).limit(50),
    admin.from("admin_audit_logs").select("actor_email,actor_role,action,target,details,created_at").order("created_at", { ascending: false }).limit(100),
    admin
      .from("admin_login_attempts")
      .select("id", { count: "exact", head: true })
      .eq("success", false)
      .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString()),
  ]);

  /* ---------------------------------------------------------- alerts */
  const alerts: { tone: "bad" | "warn" | "mut"; text: string }[] = [];
  const hourAgo = Date.now() - 3600_000;
  const failedByEmail = new Map<string, number>();
  for (const a of attempts || []) {
    if (!a.success && new Date(a.created_at).getTime() > hourAgo) {
      failedByEmail.set(a.email, (failedByEmail.get(a.email) || 0) + 1);
    }
  }
  for (const [email, n] of failedByEmail) {
    if (n >= 5) alerts.push({ tone: "bad", text: `${n} failed admin logins for ${email} in the last hour` });
  }
  if ((failedCount?.count || 0) > 0) alerts.push({ tone: "warn", text: `${failedCount?.count} failed admin login(s) in the last 24 hours` });
  if (!(await isProtectionEnabled())) {
    alerts.push({ tone: "warn", text: "IP protection is off — the admin panel is reachable from any IP (password + 2FA still apply)" });
  } else {
    try {
      const { count: blockedIpCount } = await admin
        .from("admin_ip_access_logs")
        .select("id", { count: "exact", head: true })
        .eq("access_status", "blocked")
        .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString());
      if ((blockedIpCount || 0) >= 5) alerts.push({ tone: "bad", text: `${blockedIpCount} blocked admin access attempt(s) by IP in the last 24 hours` });
    } catch { /* alert is best-effort */ }
  }
  const noTwoFactor = admins.filter((a) => !a.disabled && a.userId && !a.twoFactor);
  if (noTwoFactor.length) alerts.push({ tone: "warn", text: `${noTwoFactor.length} admin(s) without two-factor authentication` });
  const disabledCount = admins.filter((a) => a.disabled).length;
  if (disabledCount) alerts.push({ tone: "mut", text: `${disabledCount} admin account(s) disabled` });

  return NextResponse.json({
    me: { email: auth.email, role: auth.role },
    admins,
    attempts: attempts || [],
    failed24h: failedCount?.count || 0,
    audit: audit || [],
    alerts,
    ipAllowlist: sec.ipAllowlist,
    ipProtectionEnabled: await isProtectionEnabled(),
    myIp: clientIp(req),
    twoFactorBypassConfigured: !!(process.env.TWO_FACTOR_BYPASS_EMAILS || "").trim(),
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(req, ["super_admin"]);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (String(body.action || "") !== "reset2fa") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const email = String(body.email || "").trim().toLowerCase();
  if (!email) return NextResponse.json({ error: "Email is required" }, { status: 400 });

  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 500 });
  const user = (data?.users || []).find((u) => (u.email || "").toLowerCase() === email);
  if (!user) return NextResponse.json({ error: "Admin user not found" }, { status: 404 });
  const factors = user.factors || [];
  if (!factors.length) return NextResponse.json({ ok: true, message: "No two-factor enrolled for this admin" });
  for (const f of factors) {
    const { error } = await admin.auth.admin.mfa.deleteFactor({ userId: user.id, id: f.id });
    if (error) return NextResponse.json({ error: `Could not remove factor: ${error.message}` }, { status: 502 });
  }
  await writeAudit(auth.email, auth.role, "security.reset2fa", email, { factors: factors.length });
  return NextResponse.json({ ok: true, message: `Two-factor reset for ${email}` });
}
