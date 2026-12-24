// POST /api/admin/login-attempt {email, success} — public by necessity
// (a failed sign-in has no session to authorise with). Inserts one row into
// admin_login_attempts for the Security history/alerts. Fire-and-forget from
// the login page; always responds 200 so it can never block a login.
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { clientIp } from "@/lib/admin";
import { isRateLimited } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase().slice(0, 160);
    const success = body.success === true;
    if (!email) return NextResponse.json({ ok: true });
    if (await isRateLimited(req, "login-attempt", 30, 60)) return NextResponse.json({ ok: true });
    const admin = supabaseAdmin();
    if (admin) {
      await admin.from("admin_login_attempts").insert({
        email,
        success,
        ip: clientIp(req),
        user_agent: (req.headers.get("user-agent") || "").slice(0, 300),
      });
    }
  } catch {
    /* never block login on telemetry */
  }
  return NextResponse.json({ ok: true });
}
