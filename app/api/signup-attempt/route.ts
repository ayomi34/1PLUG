// POST /api/signup-attempt {email} — public beacon: AuthForm reports
// disposable-email signup blocks so Admin -> Security can show them.
// Only genuinely disposable addresses are logged; always answers ok.
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isDisposableEmail } from "@/lib/disposable-email";
import { isRateLimited } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase().slice(0, 254);
    if (await isRateLimited(req, "signup-attempt", 20, 60)) return NextResponse.json({ ok: true });
    if (email.includes("@") && email.length > 5 && isDisposableEmail(email)) {
      const admin = supabaseAdmin();
      if (admin) {
        const domain = email.split("@")[1] || "";
        await admin.from("blocked_signup_attempts").insert({ email, domain, source: "signup_form" });
      }
    }
  } catch {
    /* beacon is best-effort */
  }
  return NextResponse.json({ ok: true });
}
