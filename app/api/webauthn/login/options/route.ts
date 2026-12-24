import { NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { supabaseAdmin } from "@/lib/supabase";
import { issueChallenge, listCredentials, waHost, waRpId } from "@/lib/webauthn";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Start passwordless biometric sign-in. With an email we hint the account's
 * credentials; without one the authenticator picks from discoverable
 * passkeys (resident keys) registered on this device.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  let allowCredentials: { id: string; transports?: any }[] | undefined;
  if (email) {
    const admin = supabaseAdmin();
    if (admin) {
      const { data: profile } = await admin
        .from("profiles")
        .select("id")
        .eq("email", email)
        .maybeSingle();
      if (profile?.id) {
        const creds = await listCredentials(profile.id).catch(() => []);
        if (creds.length)
          allowCredentials = creds.map((c) => ({
            id: c.credential_id,
            transports: c.transports ? (c.transports.split(",") as any) : undefined,
          }));
      }
    }
  }
  try {
    const host = waHost(req);
    const options = await generateAuthenticationOptions({
      rpID: waRpId(host),
      challenge: issueChallenge(null, "login"),
      userVerification: "required",
      ...(allowCredentials ? { allowCredentials } : {}),
    });
    return NextResponse.json(options);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Could not start biometric sign-in." }, { status: 500 });
  }
}
