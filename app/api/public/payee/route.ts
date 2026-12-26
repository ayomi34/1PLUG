// GET /api/public/payee?code=12345678 — PayMe recipient preview.
// Returns ONLY the recipient's first name + code so a payer can confirm
// who they're about to pay before sending. No sensitive profile data.
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isRateLimited } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const firstName = (n: string | null | undefined) =>
  (n || "").trim().split(/\s+/)[0] || "OnePlug User";

export async function GET(req: Request) {
  if (await isRateLimited(req, "payee", 30, 60)) {
    return NextResponse.json({ ok: false, error: "Too many requests — please wait a moment and try again." }, { status: 429 });
  }
  const code = (new URL(req.url).searchParams.get("code") || "").replace(/\D/g, "");
  if (!/^\d{8}$/.test(code)) {
    return NextResponse.json({ ok: false, error: "Enter the recipient's 8-digit PayMe code." }, { status: 400 });
  }
  const admin = supabaseAdmin();
  if (!admin) {
    return NextResponse.json({ ok: false, error: "Payments are not available right now." }, { status: 503 });
  }
  const { data, error } = await admin
    .from("profiles")
    .select("full_name, user_code")
    .eq("user_code", code)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !data) {
    return NextResponse.json({ ok: false, error: "We couldn't find a OnePlug user with that code." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, name: firstName(data.full_name), code: data.user_code });
}
