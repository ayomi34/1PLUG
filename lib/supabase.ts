// Supabase helpers.
//
// Two modes:
//  • Live  — NEXT_PUBLIC_SUPABASE_URL + ANON_KEY set: real Auth + Postgres
//            wallet ledger (see supabase/schema.sql). SERVICE_ROLE_KEY
//            (server only) powers the wallet RPC calls in API routes.
// Supabase is REQUIRED: without these env vars auth and the wallet ledger
// are unavailable (the UI surfaces a configuration error instead).
//
// Never hard-code keys here; always read from env.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const supabaseConfigured = (): boolean =>
  !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let browserClient: SupabaseClient | null = null;

/**
 * "Keep me logged in" support: when remember-me is OFF the session is
 * written to sessionStorage (gone when the tab closes) instead of
 * localStorage (persistent). setRememberMe() is called from the auth
 * form before sign-in/sign-up; reads fall back to the other storage so
 * an existing persistent session is still picked up.
 */
let rememberMe = true;
if (typeof window !== "undefined") {
  try {
    if (window.localStorage.getItem("novavtu-remember-me") === "0") rememberMe = false;
  } catch { /* storage unavailable */ }
}
export function setRememberMe(v: boolean): void {
  rememberMe = v;
  try {
    window.localStorage.setItem("novavtu-remember-me", v ? "1" : "0");
  } catch { /* storage unavailable */ }
}
// In-memory mirror: in embedded/blocked-storage contexts (preview iframes,
// webviews, privacy-mode browsers) localStorage/sessionStorage can throw or
// silently drop writes. Mirroring the session here keeps the user signed in
// for the life of the page even when web storage is unavailable; web storage
// remains the durable store whenever it works.
const memoryStore = new Map<string, string>();
const rememberStorage = {
  getItem(key: string): string | null {
    try {
      const primary = rememberMe ? window.localStorage : window.sessionStorage;
      const secondary = rememberMe ? window.sessionStorage : window.localStorage;
      return primary.getItem(key) ?? secondary.getItem(key) ?? memoryStore.get(key) ?? null;
    } catch {
      return memoryStore.get(key) ?? null;
    }
  },
  setItem(key: string, value: string): void {
    memoryStore.set(key, value);
    try {
      const primary = rememberMe ? window.localStorage : window.sessionStorage;
      const secondary = rememberMe ? window.sessionStorage : window.localStorage;
      primary.setItem(key, value);
      secondary.removeItem(key);
    } catch { /* web storage unavailable — memory mirror still holds it */ }
  },
  removeItem(key: string): void {
    memoryStore.delete(key);
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch { /* storage unavailable */ }
  },
};

export function supabaseBrowser(): SupabaseClient | null {
  if (!supabaseConfigured()) return null;
  if (!browserClient) {
    browserClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL as string,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
      { auth: { storage: rememberStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
    );
  }
  return browserClient;
}

/** Server-side admin client (bypasses RLS). Null when not configured. */
export function supabaseAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Resolve the logged-in Supabase user from an `Authorization: Bearer …` header. */
export async function getUserFromRequest(req: Request) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  const admin = supabaseAdmin();
  if (!admin) { console.warn("[auth] Supabase admin not configured"); return null; }
  if (!token) { console.warn("[auth] no Bearer token on request"); return null; }
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) {
    // No token material logged — just the reason (expired/invalid/etc.).
    console.warn("[auth] getUser rejected token:", error?.message || "no user returned");
    return null;
  }
  return data.user;
}
