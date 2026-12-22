// Transaction PIN management (server-only storage).
// GET  /api/profile/pin  -> { hasPin, locked, lockedUntil }
// POST /api/profile/pin  { action: "set", newPin }
//                        { action: "change", currentPin, newPin }
//                        { action: "verify", pin }
// PINs are 4 digits, stored only as a salted scrypt hash in
// public.transaction_pins (no anon/authenticated access; service role only).
import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { supabaseAdmin, getUserFromRequest } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PIN_RE = /^\d{4}$/;
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

function hashPin(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 64).toString("hex");
}

function verifyPin(pin: string, row: { pin_hash: string; salt: string }): boolean {
  const candidate = Buffer.from(hashPin(pin, row.salt), "hex");
  const stored = Buffer.from(row.pin_hash, "hex");
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

function pinStatus(row: any) {
  const lockedUntil = row?.locked_until ? new Date(row.locked_until) : null;
  return {
    hasPin: !!row,
    locked: !!lockedUntil && lockedUntil.getTime() > Date.now(),
    lockedUntil: row?.locked_until || null,
  };
}

export async function GET(req: Request) {
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Accounts are not configured on the server yet." }, { status: 503 });
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  const { data, error } = await admin
    .from("transaction_pins")
    .select("user_id, locked_until")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(pinStatus(data));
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

  const action = String(body.action || "");
  const currentPin = action === "verify" ? String(body.pin || "") : String(body.currentPin || "");
  const newPin = String(body.newPin || "");
  if (["set", "change"].includes(action) && !PIN_RE.test(newPin)) {
    return NextResponse.json({ error: "Your transaction PIN must be exactly 4 digits." }, { status: 400 });
  }
  if ((action === "change" || action === "verify") && !PIN_RE.test(currentPin)) {
    return NextResponse.json({ error: "Enter your current 4-digit PIN." }, { status: 400 });
  }

  const { data: row, error: fetchError } = await admin
    .from("transaction_pins")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (fetchError) return NextResponse.json({ error: fetchError.message }, { status: 500 });

  const status = pinStatus(row);
  if (status.locked) {
    return NextResponse.json(
      { error: `PIN locked for safety. Try again after ${new Date(status.lockedUntil).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" })}.`, ...status },
      { status: 423 }
    );
  }

  async function recordFailedAttempt() {
    const attempts = Number(row?.failed_attempts || 0) + 1;
    const locked = attempts >= MAX_ATTEMPTS;
    const lockedUntil = locked ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString() : null;
    await admin!
      .from("transaction_pins")
      .update({
        failed_attempts: locked ? 0 : attempts,
        locked_until: lockedUntil,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user!.id);
    return locked;
  }

  if (action === "set") {
    if (row) return NextResponse.json({ error: "A transaction PIN is already set. Use Change PIN to update it." }, { status: 400 });
    const salt = crypto.randomBytes(16).toString("hex");
    const { error } = await admin.from("transaction_pins").insert({
      user_id: user.id,
      pin_hash: hashPin(newPin, salt),
      salt,
      failed_attempts: 0,
      locked_until: null,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, hasPin: true, locked: false, lockedUntil: null });
  }

  if (action === "verify") {
    if (!row) return NextResponse.json({ error: "No transaction PIN has been set yet." }, { status: 400 });
    if (!verifyPin(currentPin, row)) {
      const locked = await recordFailedAttempt();
      return NextResponse.json(
        { error: locked ? "Incorrect PIN. PIN locked for 15 minutes for safety." : "Incorrect PIN. Please try again." },
        { status: 401 }
      );
    }
    await admin.from("transaction_pins").update({ failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() }).eq("user_id", user.id);
    return NextResponse.json({ ok: true, hasPin: true, locked: false, lockedUntil: null });
  }

  if (action === "change") {
    if (!row) return NextResponse.json({ error: "No transaction PIN has been set yet. Create one first." }, { status: 400 });
    if (!verifyPin(currentPin, row)) {
      const locked = await recordFailedAttempt();
      return NextResponse.json(
        { error: locked ? "Current PIN is incorrect. PIN locked for 15 minutes for safety." : "Current PIN is incorrect." },
        { status: 401 }
      );
    }
    const salt = crypto.randomBytes(16).toString("hex");
    const { error } = await admin
      .from("transaction_pins")
      .update({
        pin_hash: hashPin(newPin, salt),
        salt,
        failed_attempts: 0,
        locked_until: null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, hasPin: true, locked: false, lockedUntil: null });
  }

  return NextResponse.json({ error: "Unknown PIN action." }, { status: 400 });
}
