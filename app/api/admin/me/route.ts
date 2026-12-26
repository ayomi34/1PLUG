// GET /api/admin/me — is the logged-in user an admin, and with what role?
// (drives the "Admin Panel" row visibility + panel permission hints)
// Also enforces IP whitelisting: an approved-role user on an unapproved IP
// gets isAdmin:false with ipBlocked details (detected IP + reference ID),
// except audited break-glass super admins (env-listed + MFA-verified).
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/supabase";
import { resolveAdmin, passesTwoFactor } from "@/lib/admin";
import { checkAdminIp, breakGlassEmails, logIpAccess, requestRoute, IP_BLOCKED_MESSAGE } from "@/lib/admin-ip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ isAdmin: false });
  const acct = await resolveAdmin(user.email);
  if (!acct) return NextResponse.json({ isAdmin: false, email: user.email || null, role: null });

  const ipCheck = await checkAdminIp(req);
  if (ipCheck.enabled && !ipCheck.allowed) {
    const bgCandidate = acct.role === "super_admin" && breakGlassEmails().includes(acct.email);
    if (!(bgCandidate && (await passesTwoFactor(req, user)))) {
      const referenceId = crypto.randomUUID();
      await logIpAccess({
        ip: ipCheck.clientIp,
        userId: user.id,
        route: requestRoute(req),
        status: "blocked",
        reason: ipCheck.reason,
        userAgent: req.headers.get("user-agent"),
      });
      return NextResponse.json({
        isAdmin: false,
        email: user.email || null,
        role: acct.role,
        ipBlocked: true,
        ip: ipCheck.clientIp,
        referenceId,
        error: IP_BLOCKED_MESSAGE,
      });
    }
    return NextResponse.json({
      isAdmin: true,
      email: user.email || null,
      role: acct.role,
      clientIp: ipCheck.clientIp,
      protectionEnabled: true,
      ipViaBreakGlass: true,
    });
  }

  if (ipCheck.enabled) {
    await logIpAccess({
      ip: ipCheck.clientIp,
      userId: user.id,
      route: requestRoute(req),
      status: "allowed",
      reason: ipCheck.reason,
      userAgent: req.headers.get("user-agent"),
    });
  }
  return NextResponse.json({
    isAdmin: true,
    email: user.email || null,
    role: acct.role,
    clientIp: ipCheck.clientIp,
    protectionEnabled: ipCheck.enabled,
  });
}
