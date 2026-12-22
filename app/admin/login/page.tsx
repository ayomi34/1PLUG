"use client";

// Dedicated admin sign-in. Uses the same Supabase account as the customer
// login, but only the allowlisted admin email(s) (ADMIN_EMAILS) may proceed
// into /admin — everyone else is signed straight back out. The real
// security boundary remains the server-side check in lib/admin.ts; this
// page is just the front door.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase";
import { SITE_NAME } from "@/lib/site";
import { Spinner } from "@/components/Loading";
import ErrorPopup from "@/components/ErrorPopup";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // "yes" | "no" | "error" — a network/server hiccup must never be
  // misreported as "not an admin" (which would sign the user out).
  async function checkIsAdmin(accessToken: string): Promise<"yes" | "no" | "error"> {
    try {
      const res = await fetch("/api/admin/me", { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!res.ok) return "error";
      const data = await res.json().catch(() => ({}));
      return data.isAdmin ? "yes" : "no";
    } catch {
      return "error";
    }
  }

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      if (!sb) { setChecking(false); return; }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (token && (await checkIsAdmin(token)) === "yes") {
        router.replace("/admin");
        return;
      }
      setChecking(false);
    })();
  }, [router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const sb = supabaseBrowser();
    if (!sb) {
      setError("Accounts are not configured on this site yet.");
      return;
    }
    setBusy(true);
    try {
      const { data, error: authError } = await sb.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authError) throw authError;
      const token = data.session?.access_token || "";
      const verdict = token ? await checkIsAdmin(token) : "error";
      if (verdict === "error") {
        throw new Error("Signed in, but admin access couldn't be verified right now. Please check your connection and try again — if it keeps happening, the server may be missing ADMIN_EMAILS for your email.");
      }
      if (verdict === "no") {
        await sb.auth.signOut().catch(() => {});
        throw new Error("This account is not an admin account. Sign in with the owner admin email to continue.");
      }
      router.replace("/admin");
    } catch (err: any) {
      setError(err?.message || "Admin sign-in failed. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      {error && <ErrorPopup message={error} onClose={() => setError(null)} />}
      <div className="auth-card">
        <div className="auth-brand">
          <img src="/branding/logo-green.png" alt="1PLUG" style={{ height: 44, width: "auto", display: "block" }} />
        </div>
        <h1 style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <ShieldCheck size={22} style={{ color: "var(--green-600)" }} /> Admin Login
        </h1>
        <p className="auth-sub">
          Restricted area for the {SITE_NAME} administrator. Sign in with the
          owner admin account to manage users, wallets, providers and support.
        </p>

        {checking ? (
          <div style={{ textAlign: "center", padding: "28px 0" }}>
            <Spinner size={28} />
            <p className="muted" style={{ marginTop: 10 }}>Checking session…</p>
          </div>
        ) : (
          <form onSubmit={onSubmit}>
            <div className="field">
              <label htmlFor="adminEmail">Admin email</label>
              <input
                id="adminEmail"
                className="input"
                type="email"
                required
                autoComplete="username"
                placeholder="Owner admin email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="adminPassword">Password</label>
              <input
                id="adminPassword"
                className="input"
                type="password"
                required
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <p style={{ textAlign: "right", margin: "0 0 10px" }}>
              <a className="auth-link" href="/login">Forgot password?</a>
            </p>
            <button type="submit" className="btn block" disabled={busy}>
              {busy ? <><Spinner size={16} /> Signing in…</> : "Sign in to Admin Panel"}
            </button>
          </form>
        )}

        <p className="auth-foot" style={{ marginTop: 18 }}>
          Not the admin?{" "}
          <a className="auth-link" href="/login">Customer login →</a>
        </p>
        <p className="auth-foot">© {new Date().getFullYear()} {SITE_NAME}. Restricted access — unauthorised attempts are logged.</p>
      </div>
    </div>
  );
}
