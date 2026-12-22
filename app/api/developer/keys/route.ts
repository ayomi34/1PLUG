// Developer API key management for the signed-in user.
// GET  -> list of the user's keys (metadata only, never the secret)
// POST { name }              -> create a key; the plaintext secret is returned
//                               exactly once in the response and never stored
//                               (only its SHA-256 hash + a short prefix are).
// POST { action:"revoke", id } -> revoke a key.
import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { supabaseAdmin, getUserFromRequest } from "@/lib/supabase";
import { isUuid } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SCOPES = ["wallet:read", "transactions:read"];

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function shape(row: any) {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes || [],
    lastUsedAt: row.last_used_at || null,
    expiresAt: row.expires_at || null,
    revokedAt: row.revoked_at || null,
    createdAt: row.created_at,
  };
}

export async function GET(req: Request) {
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Accounts are not configured on the server yet." }, { status: 503 });
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const { data, error } = await admin
    .from("api_keys")
    .select("id, name, prefix, scopes, last_used_at, expires_at, revoked_at, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ keys: (data || []).map(shape) });
}

export async function POST(req: Request) {
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Accounts are not configured on the server yet." }, { status: 503 });
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (body.action === "revoke") {
    const id = String(body.id || "");
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid API key." }, { status: 400 });
    const { error } = await admin
      .from("api_keys")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .is("revoked_at", null);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  const name = String(body.name || "My API key").trim().slice(0, 60) || "My API key";
  const secret = `nova_sk_${crypto.randomBytes(24).toString("base64url")}`;
  const prefix = secret.slice(0, 16);
  const { data, error } = await admin
    .from("api_keys")
    .insert({
      user_id: user.id,
      name,
      prefix,
      key_hash: sha256(secret),
      scopes: SCOPES,
    })
    .select("id, name, prefix, scopes, last_used_at, expires_at, revoked_at, created_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // `key` is shown once to the owner only; the database stores just its hash.
  return NextResponse.json({ key: secret, record: shape(data) }, { status: 201 });
}
