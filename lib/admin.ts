// Admin authorisation (SERVER ONLY).
//
// The admin panel is gated by an email allowlist: ADMIN_EMAILS (comma
// separated) in the server env. When unset it falls back to the site
// owner's account so the panel works out of the box; set ADMIN_EMAILS on
// the deployment to change who can administer 1PLUG.
//
// Every /api/admin/* route MUST call requireAdmin() first — the panel UI
// is only a convenience; the server check is the actual security boundary.
import type { User } from "@supabase/supabase-js";
import { getUserFromRequest } from "./supabase";

const FALLBACK_ADMIN_EMAILS = ["akinolaayomide311@gmail.com", "mide.akinolaa@gmail.com"];

export function adminEmails(): string[] {
  const fromEnv = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return fromEnv.length ? fromEnv : FALLBACK_ADMIN_EMAILS;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return adminEmails().includes(email.toLowerCase());
}

export type AdminCheck =
  | { ok: true; user: User }
  | { ok: false; status: 401 | 403; error: string };

export async function requireAdmin(req: Request): Promise<AdminCheck> {
  const user = await getUserFromRequest(req);
  if (!user) return { ok: false, status: 401, error: "You must be logged in" };
  if (!isAdminEmail(user.email)) return { ok: false, status: 403, error: "Admin access only" };
  return { ok: true, user };
}
