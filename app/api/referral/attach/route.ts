// POST /api/referral/attach { code }
// Resolves an 8-digit referral ID (profiles.user_code, derived from the
// referrer's user id) to a profile and records referred_by on the signed-in
// user's profile — once only; never overwrites an existing referrer and
// never refers a user to themselves. Legacy full-UUID codes also resolve.
import { NextResponse } from "next/server";
import { supabaseAdmin, getUserFromRequest } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ ok: false, error: "Accounts are not configured." }, { status: 503 });
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ ok: false, error: "Please sign in again." }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }
  const code = String(body.code || "").trim();
  if (!code) return NextResponse.json({ ok: false, error: "No referral code supplied." }, { status: 400 });

  // Resolve referrer: 8-digit user_code first, then legacy UUID.
  let referrerId: string | null = null;
  const clean = code.replace(/\D/g, "");
  if (/^\d{8}$/.test(clean)) {
    const { data } = await admin.from("profiles").select("id").eq("user_code", clean).maybeSingle();
    referrerId = data?.id || null;
  }
  if (!referrerId && UUID_RE.test(code)) {
    const { data } = await admin.from("profiles").select("id").eq("id", code).maybeSingle();
    referrerId = data?.id || null;
  }
  if (!referrerId) return NextResponse.json({ ok: false, error: "Referral ID not found." });
  if (referrerId === user.id) return NextResponse.json({ ok: false, error: "You cannot refer yourself." });

  const { data: existing } = await admin
    .from("profiles")
    .select("referred_by")
    .eq("id", user.id)
    .maybeSingle();
  if (existing) {
    if (existing.referred_by) return NextResponse.json({ ok: true, attached: false, reason: "already_attached" });
    const { error } = await admin
      .from("profiles")
      .update({ referred_by: referrerId })
      .eq("id", user.id)
      .is("referred_by", null);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, attached: true });
  }

  // Profile row not created yet (e.g. email confirmation just completed):
  // create a minimal row carrying the referral.
  const { error } = await admin.from("profiles").insert({
    id: user.id,
    email: (user as any).email || null,
    full_name: (user as any).user_metadata?.full_name || null,
    phone: (user as any).user_metadata?.phone || null,
    referred_by: referrerId,
  });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, attached: true });
}
