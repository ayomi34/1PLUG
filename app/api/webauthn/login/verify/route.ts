import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { verifyAssertion, waHost } from "@/lib/webauthn";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Verify a biometric assertion, then mint a Supabase magic-link token-hash
 * the browser exchanges (verifyOtp) for a normal session — so passkey
 * sign-in lands on exactly the same session as password sign-in.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const credential = body.credential;
  if (!credential?.id)
    return NextResponse.json({ error: "Invalid authenticator response." }, { status: 400 });
  let userId: string;
  try {
    ({ userId } = await verifyAssertion({
      credentialJSON: credential,
      purpose: "login",
      host: waHost(req),
    }));
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Biometric sign-in failed." }, { status: 401 });
  }
  const admin = supabaseAdmin();
  if (!admin)
    return NextResponse.json({ error: "Accounts are not configured on the server yet." }, { status: 503 });
  const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId);
  const email = userData?.user?.email;
  if (userError || !email)
    return NextResponse.json({ error: "Could not find the account for this device." }, { status: 401 });
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash)
    return NextResponse.json({ error: "Could not complete biometric sign-in. Please try again." }, { status: 500 });
  return NextResponse.json({ tokenHash });
}
