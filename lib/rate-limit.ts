// DB-backed rate limiting (shared across serverless instances via the
// rate_limit_hit RPC — see migration 20261224000005). Best-effort by design:
// if the limiter itself is unavailable, requests pass rather than breaking
// legitimate traffic; abuse-sensitive paths layer auth/PIN locks on top.
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { clientIp } from "@/lib/admin";

/**
 * Records a hit and returns true when the caller is OVER the limit.
 * Default key is per-IP (`bucket:ip`); pass keyOverride for per-user limits.
 */
export async function isRateLimited(
  req: Request,
  bucket: string,
  limit: number,
  windowSeconds: number,
  keyOverride?: string
): Promise<boolean> {
  const admin = supabaseAdmin();
  if (!admin) return false;
  const key = keyOverride || `${bucket}:${clientIp(req)}`;
  try {
    const { data, error } = await admin.rpc("rate_limit_hit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error("[rate-limit] rpc failed:", error.message);
      return false;
    }
    return data === true;
  } catch (e: any) {
    console.error("[rate-limit] failed:", e?.message || e);
    return false;
  }
}

export const rateLimitResponse = (error = "Too many requests — please wait a moment and try again.") =>
  NextResponse.json({ error }, { status: 429 });
