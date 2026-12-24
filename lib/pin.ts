// Shared transaction-PIN verification (server-only).
// PINs are 4 digits, stored as a salted scrypt hash in
// public.transaction_pins (same storage as /api/profile/pin).
// Used by the purchase endpoint to require a correct PIN on every
// transaction before any wallet debit happens.
import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase";

const PIN_RE = /^\d{4}$/;
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

export function hashPin(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 64).toString("hex");
}

export function verifyPin(pin: string, row: { pin_hash: string; salt: string }): boolean {
  const candidate = Buffer.from(hashPin(pin, row.salt), "hex");
  const stored = Buffer.from(row.pin_hash, "hex");
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

export type PinCheckResult =
  | { ok: true }
  | { ok: false; status: number; code: string; error: string };

export async function verifyTransactionPin(userId: string, pin: string): Promise<PinCheckResult> {
  const admin = supabaseAdmin();
  if (!admin)
    return { ok: false, status: 503, code: "PIN_UNAVAILABLE", error: "Accounts are not configured on the server yet." };
  if (!PIN_RE.test(pin || ""))
    return { ok: false, status: 400, code: "PIN_REQUIRED", error: "Enter your 4-digit transaction PIN." };

  const { data: row, error } = await admin
    .from("transaction_pins")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error)
    return { ok: false, status: 500, code: "PIN_UNAVAILABLE", error: "Could not verify your PIN. Please try again." };
  if (!row)
    return { ok: false, status: 400, code: "PIN_NOT_SET", error: "No transaction PIN has been set yet. Create one to continue." };

  const lockedUntil = row.locked_until ? new Date(row.locked_until) : null;
  if (lockedUntil && lockedUntil.getTime() > Date.now())
    return {
      ok: false,
      status: 423,
      code: "PIN_LOCKED",
      error: `PIN locked for safety. Try again after ${lockedUntil.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" })}.`,
    };

  if (!verifyPin(pin, row)) {
    const attempts = Number(row.failed_attempts || 0) + 1;
    const locked = attempts >= MAX_ATTEMPTS;
    await admin
      .from("transaction_pins")
      .update({
        failed_attempts: locked ? 0 : attempts,
        locked_until: locked ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString() : row.locked_until,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId);
    return locked
      ? { ok: false, status: 423, code: "PIN_LOCKED", error: "Incorrect PIN. PIN locked for 15 minutes for safety." }
      : { ok: false, status: 403, code: "PIN_INCORRECT", error: "Incorrect PIN. Please try again." };
  }

  if (row.failed_attempts || row.locked_until) {
    await admin
      .from("transaction_pins")
      .update({ failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
  }
  return { ok: true };
}
