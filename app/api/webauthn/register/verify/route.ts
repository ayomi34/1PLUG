import { NextResponse } from "next/server";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { getUserFromRequest } from "@/lib/supabase";
import {
  challengeFromClientDataJSON,
  saveCredential,
  verifyChallenge,
  waHost,
  waOrigins,
  waRpId,
} from "@/lib/webauthn";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Verify a new passkey attestation and store its public key. */
export async function POST(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user)
    return NextResponse.json({ error: "You must be logged in to enable biometrics" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const credential = body.credential;
  const label = typeof body.label === "string" ? body.label.slice(0, 60) : null;
  if (!credential?.id || !credential?.response?.clientDataJSON)
    return NextResponse.json({ error: "Invalid authenticator response." }, { status: 400 });
  try {
    const host = waHost(req);
    const challengeStr = challengeFromClientDataJSON(credential.response.clientDataJSON);
    const payload = verifyChallenge(challengeStr, "register");
    if (payload.uid !== user.id)
      return NextResponse.json({ error: "Security check was issued for a different account." }, { status: 403 });
    const verification = await verifyRegistrationResponse({
      response: credential,
      expectedChallenge: challengeStr,
      expectedOrigin: waOrigins(host),
      expectedRPID: waRpId(host),
      requireUserVerification: true,
    });
    if (!verification.verified || !verification.registrationInfo)
      return NextResponse.json({ error: "Biometric registration could not be verified." }, { status: 400 });
    const cred = verification.registrationInfo.credential;
    await saveCredential({
      userId: user.id,
      credentialId: cred.id,
      publicKey: cred.publicKey,
      counter: cred.counter,
      transports:
        (credential.response.transports as string[] | undefined) || (cred as any).transports,
      label,
    });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Could not verify biometrics." }, { status: 400 });
  }
}
