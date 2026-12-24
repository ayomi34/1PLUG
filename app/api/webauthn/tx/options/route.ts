import { NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { getUserFromRequest } from "@/lib/supabase";
import { issueChallenge, listCredentials, waHost, waRpId } from "@/lib/webauthn";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Issue a fresh biometric challenge for authorizing one transaction. */
export async function POST(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user)
    return NextResponse.json({ error: "You must be logged in to make a purchase" }, { status: 401 });
  try {
    const creds = await listCredentials(user.id);
    if (!creds.length)
      return NextResponse.json(
        { error: "Biometrics aren't enabled on your account yet.", code: "BIOMETRIC_NOT_SET" },
        { status: 400 }
      );
    const host = waHost(req);
    const options = await generateAuthenticationOptions({
      rpID: waRpId(host),
      challenge: issueChallenge(user.id, "tx"),
      allowCredentials: creds.map((c) => ({
        id: c.credential_id,
        transports: c.transports ? (c.transports.split(",") as any) : undefined,
      })),
      userVerification: "required",
    });
    return NextResponse.json(options);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Could not start biometric confirmation." }, { status: 500 });
  }
}
