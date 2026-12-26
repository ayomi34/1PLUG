// WebAuthn (passkey) verification — server-only.
// Credentials live in public.webauthn_credentials; challenges are stateless
// HMAC-signed, purpose-bound payloads with a 5-minute expiry, so nothing
// needs storing server-side between options and verify on serverless.
// Biometric templates never leave the device — the authenticator signs a
// fresh challenge with its private key and we verify the signature here.
import crypto from "node:crypto";
import {
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { supabaseAdmin } from "@/lib/supabase";

export type WaPurpose = "register" | "login" | "tx";
const CHALLENGE_TTL_MS = 5 * 60_000;

export const WA_RP_NAME = process.env.NEXT_PUBLIC_SITE_NAME || "OnePlug";

export function waHost(req: Request): string {
  const fwd = (req.headers.get("x-forwarded-host") || "").split(",")[0].trim();
  return fwd || (req.headers.get("host") || "1plug.vercel.app").trim();
}
export function waRpId(host: string): string {
  return host.split(":")[0];
}
export function waOrigins(host: string): string[] {
  const hostname = host.split(":")[0];
  if (hostname === "localhost" || hostname === "127.0.0.1")
    return [`http://${host}`, `https://${host}`];
  return [`https://${host}`];
}

// ---- Challenges -------------------------------------------------------------

function challengeSecret(): string {
  return (
    process.env.WEBAUTHN_CHALLENGE_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "1plug-webauthn-dev-secret"
  );
}
function sign(encoded: string): string {
  return crypto.createHmac("sha256", challengeSecret()).update(encoded).digest("base64url");
}

export interface WaChallengePayload {
  uid: string | null;
  purpose: WaPurpose;
  exp: number;
  nonce: string;
}

export function issueChallenge(uid: string | null, purpose: WaPurpose): string {
  const payload: WaChallengePayload = {
    uid,
    purpose,
    exp: Date.now() + CHALLENGE_TTL_MS,
    nonce: crypto.randomBytes(16).toString("base64url"),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  // Single base64url token (the browser lib decodes/re-encodes challenges),
  // wrapping "<payload>.<hmac>".
  return Buffer.from(`${encoded}.${sign(encoded)}`, "utf8").toString("base64url");
}

export function verifyChallenge(challenge: string, purpose: WaPurpose): WaChallengePayload {
  // The options generator re-encodes the challenge string we pass in, so the
  // value echoed back in clientDataJSON may be wrapped in one extra
  // base64url layer. Unwrap until the "<payload>.<hmac>" form appears.
  let raw = "";
  let current = String(challenge || "");
  for (let i = 0; i < 3; i++) {
    raw = Buffer.from(current, "base64url").toString("utf8");
    if (raw.includes(".")) break;
    current = raw;
  }
  const [encoded, sig] = raw.split(".");
  if (!encoded || !sig) throw new Error("Invalid security challenge. Please try again.");
  const expected = Buffer.from(sign(encoded));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected))
    throw new Error("Invalid security challenge. Please try again.");
  let payload: WaChallengePayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw new Error("Invalid security challenge. Please try again.");
  }
  if (payload.purpose !== purpose) throw new Error("Invalid security challenge. Please try again.");
  if (!payload.exp || payload.exp < Date.now())
    throw new Error("Security check expired. Please try again.");
  return payload;
}

export function challengeFromClientDataJSON(clientDataJSON: string): string {
  const parsed = JSON.parse(Buffer.from(clientDataJSON, "base64url").toString("utf8"));
  if (!parsed?.challenge) throw new Error("Invalid authenticator response.");
  return String(parsed.challenge);
}

export function uuidToBytes(id: string): Uint8Array {
  const hex = id.replace(/-/g, "");
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

// ---- Credential store -------------------------------------------------------

export interface WaCredentialRow {
  id: string;
  user_id: string;
  credential_id: string;
  public_key: string;
  counter: number;
  transports: string | null;
  label: string | null;
  created_at: string;
  last_used_at: string | null;
}

export async function listCredentials(userId: string): Promise<WaCredentialRow[]> {
  const admin = supabaseAdmin();
  if (!admin) return [];
  const { data, error } = await admin
    .from("webauthn_credentials")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (error) throw new Error("Could not read your biometric devices.");
  return (data || []) as WaCredentialRow[];
}

export async function findCredential(credentialId: string): Promise<WaCredentialRow | null> {
  const admin = supabaseAdmin();
  if (!admin) return null;
  const { data } = await admin
    .from("webauthn_credentials")
    .select("*")
    .eq("credential_id", credentialId)
    .maybeSingle();
  return (data as WaCredentialRow) || null;
}

export async function saveCredential(input: {
  userId: string;
  credentialId: string;
  publicKey: Uint8Array;
  counter: number;
  transports?: string[];
  label?: string | null;
}): Promise<void> {
  const admin = supabaseAdmin();
  if (!admin) throw new Error("Accounts are not configured on the server yet.");
  const { error } = await admin.from("webauthn_credentials").upsert(
    {
      user_id: input.userId,
      credential_id: input.credentialId,
      public_key: Buffer.from(input.publicKey).toString("base64url"),
      counter: input.counter || 0,
      transports: input.transports?.length ? input.transports.join(",") : null,
      label: input.label || null,
      last_used_at: new Date().toISOString(),
    },
    { onConflict: "credential_id" }
  );
  if (error) throw new Error("Could not save this device's biometrics.");
}

export async function touchCredential(id: string, counter: number): Promise<void> {
  const admin = supabaseAdmin();
  if (!admin) return;
  await admin
    .from("webauthn_credentials")
    .update({ counter, last_used_at: new Date().toISOString() })
    .eq("id", id);
}

export async function deleteCredential(id: string, userId: string): Promise<boolean> {
  const admin = supabaseAdmin();
  if (!admin) return false;
  const { data, error } = await admin
    .from("webauthn_credentials")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");
  return !error && !!data?.length;
}

// ---- Assertion verification (passwordless login + transactions) -------------

export async function verifyAssertion(input: {
  credentialJSON: AuthenticationResponseJSON;
  purpose: "login" | "tx";
  host: string;
  expectedUserId?: string;
}): Promise<{ userId: string; credentialRowId: string }> {
  const { credentialJSON, purpose, host, expectedUserId } = input;
  if (!credentialJSON?.id || !credentialJSON?.response?.clientDataJSON)
    throw new Error("Invalid authenticator response.");
  const challengeStr = challengeFromClientDataJSON(credentialJSON.response.clientDataJSON);
  const payload = verifyChallenge(challengeStr, purpose);
  if (expectedUserId && payload.uid && payload.uid !== expectedUserId)
    throw new Error("Biometric check was issued for a different account.");
  const row = await findCredential(credentialJSON.id);
  if (!row) throw new Error("Biometrics aren't registered for this account on this device yet.");
  if (expectedUserId && row.user_id !== expectedUserId)
    throw new Error("This device's biometrics belong to a different account.");
  const verification = await verifyAuthenticationResponse({
    response: credentialJSON,
    expectedChallenge: challengeStr,
    expectedOrigin: waOrigins(host),
    expectedRPID: waRpId(host),
    credential: {
      id: row.credential_id,
      publicKey: new Uint8Array(Buffer.from(row.public_key, "base64url")) as any,
      counter: Number(row.counter || 0),
    },
    requireUserVerification: true,
  });
  if (!verification.verified) throw new Error("Biometric verification failed. Please try again.");
  await touchCredential(row.id, verification.authenticationInfo.newCounter);
  return { userId: row.user_id, credentialRowId: row.id };
}
