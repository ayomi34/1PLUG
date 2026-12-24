import { NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { getUserFromRequest } from "@/lib/supabase";
import {
  WA_RP_NAME,
  issueChallenge,
  listCredentials,
  uuidToBytes,
  waHost,
  waRpId,
} from "@/lib/webauthn";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Start biometric (passkey) registration for the logged-in user. */
export async function POST(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user)
    return NextResponse.json({ error: "You must be logged in to enable biometrics" }, { status: 401 });
  try {
    const existing = await listCredentials(user.id);
    const host = waHost(req);
    const options = await generateRegistrationOptions({
      rpName: WA_RP_NAME,
      rpID: waRpId(host),
      userName: user.email || user.id,
      userDisplayName: user.email || undefined,
      userID: uuidToBytes(user.id) as any,
      challenge: issueChallenge(user.id, "register"),
      attestationType: "none",
      authenticatorSelection: { userVerification: "required", residentKey: "preferred" },
      excludeCredentials: existing.map((c) => ({
        id: c.credential_id,
        transports: c.transports ? (c.transports.split(",") as any) : undefined,
      })),
    });
    return NextResponse.json(options);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Could not start biometric setup." }, { status: 500 });
  }
}
