// POST /api/password-reset/request { email }
// Sends a password-reset email ONLY when the address belongs to a
// registered OnePlug account. Unregistered emails are rejected here, before
// Supabase is ever asked to send anything — so strangers cannot use the
// Forgot password form to request reset links/codes for addresses that
// have no account. Rate-limited per email (5/hr) and per IP (20/hr).
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isRateLimited, rateLimitResponse } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const email = String(body?.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  if (await isRateLimited(req, "pwreset", 5, 3600, `pwreset:${email}`)) {
    return rateLimitResponse("Too many reset requests for this email — please wait an hour and try again.");
  }
  if (await isRateLimited(req, "pwreset-ip", 20, 3600)) {
    return rateLimitResponse();
  }

  const admin = supabaseAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Accounts are not configured on the server yet." }, { status: 503 });
  }

  // Registered-account check (profiles rows are created for every auth
  // user by the handle_new_user trigger).
  const { data: byExact } = await admin
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  let registered = !!byExact;
  if (!registered) {
    const escaped = email.replace(/([\\%_])/g, "\\$1");
    const { data: byPattern } = await admin
      .from("profiles")
      .select("id")
      .ilike("email", escaped)
      .maybeSingle();
    registered = !!byPattern;
  }
  if (!registered) {
    return NextResponse.json(
      { error: "No account is registered with this email address. Check the spelling or sign up first." },
      { status: 404 }
    );
  }

  // Callback must return to the SAME host the browser is using right now
  // (same pattern as Paystack initialize): honour the env origin only when
  // its host matches the request host.
  const fwdHost = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0].trim();
  const fwdProto = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim() || (fwdHost.includes("localhost") || fwdHost.includes("127.0.0.1") ? "http" : "https");
  const requestOrigin = fwdHost ? `${fwdProto}://${fwdHost}` : new URL(req.url).origin;
  let origin = requestOrigin;
  const envOrigin = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  try { if (envOrigin && new URL(envOrigin).host === new URL(requestOrigin).host) origin = envOrigin; } catch { /* keep request origin */ }

  const { error } = await admin.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin.replace(/\/$/, "")}/reset-password`,
  });
  if (error) {
    const rateLimited = /rate|security|wait|second|limit/i.test(error.message || "");
    return NextResponse.json(
      { error: rateLimited ? "Please wait a moment before requesting another email." : "Could not send the reset email. Please try again." },
      { status: rateLimited ? 429 : 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
