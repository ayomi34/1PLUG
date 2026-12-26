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
  const [totp, setTotp] = useState<{ factorId: string; challengeId: string } | null>(null);
  const [code, setCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);
  const [ipBlock, setIpBlock] = useState<{ ip: string | null; referenceId?: string } | null>(null);

  function recordAttempt(ok: boolean) {
    fetch("/api/admin/login-attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), success: ok }),
      keepalive: true,
    }).catch(() => {});
  }

  async function startTotpChallenge(sb: any): Promise<boolean> {
    const { data } = await sb.auth.mfa.listFactors();
    const f = data?.totp?.find((x: any) => x.status === "verified");
    if (!f) return false;
    const { data: ch } = await sb.auth.mfa.challenge({ factorId: f.id });
    if (!ch) return false;
    setTotp({ factorId: f.id, challengeId: ch.id });
    return true;
  }

  // "yes" | "no" | "error" | "ip-blocked" — a network/server hiccup must never be
  // misreported as "not an admin" (which would sign the user out).
  async function checkIsAdmin(accessToken: string): Promise<"yes" | "no" | "error" | "ip-blocked"> {
    try {
      const res = await fetch("/api/admin/me", { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!res.ok) return "error";
      const data = await res.json().catch(() => ({}));
      if (data.ipBlocked) {
        setIpBlock({ ip: data.ip || null, referenceId: data.referenceId });
        return "ip-blocked";
      }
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
      const verdict0 = token ? await checkIsAdmin(token) : "no";
      if (token && verdict0 === "ip-blocked") {
        await sb.auth.signOut().catch(() => {});
        setChecking(false);
        return;
      }
      if (token && verdict0 === "yes") {
        const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
          if (await startTotpChallenge(sb)) { setChecking(false); return; }
        }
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
      if (authError) {
        recordAttempt(false);
        throw authError;
      }
      const token = data.session?.access_token || "";
      const verdict = token ? await checkIsAdmin(token) : "error";
      if (verdict === "ip-blocked") {
        recordAttempt(false);
        await sb.auth.signOut().catch(() => {});
        throw new Error("Access denied. Your IP address is not authorized to access this administrative resource. See the notice on this page for your detected IP and reference ID.");
      }
      if (verdict === "error") {
        throw new Error("Signed in, but admin access couldn't be verified right now. Please check your connection and try again — if it keeps happening, the server may be missing ADMIN_EMAILS for your email.");
      }
      if (verdict === "no") {
        recordAttempt(false);
        await sb.auth.signOut().catch(() => {});
        throw new Error("This account is not an admin account. Sign in with the owner admin email to continue.");
      }
      if (await startTotpChallenge(sb)) {
        setBusy(false);
        return;
      }
      recordAttempt(true);
      router.replace("/admin");
    } catch (err: any) {
      setError(err?.message || "Admin sign-in failed. Please try again.");
      setBusy(false);
    }
  }

  async function onTotpSubmit(e: React.FormEvent) {
    e.preventDefault();
    const sb = supabaseBrowser();
    if (!sb || !totp) return;
    setError(null);
    setTotpBusy(true);
    const { error } = await sb.auth.mfa.verify({
      factorId: totp.factorId,
      challengeId: totp.challengeId,
      code: code.trim(),
    });
    if (error) {
      recordAttempt(false);
      setError("Invalid authenticator code — please try again.");
      setTotpBusy(false);
      return;
    }
    recordAttempt(true);
    router.replace("/admin");
  }

  return (
    <div className="auth-shell">
      {error && <ErrorPopup message={error} onClose={() => setError(null)} />}
      <div className="auth-card">
        <div className="auth-brand">
          <img src="/branding/logo-green.png" alt="OnePlug" style={{ height: 44, width: "auto", display: "block" }} />
        </div>
        <h1 style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <ShieldCheck size={22} style={{ color: "var(--green-600)" }} /> Admin Login
        </h1>

        {ipBlock && (
          <div style={{ border: "1px solid #f5d6d0", background: "#fdf3f1", borderRadius: 10, padding: 14, marginBottom: 16 }}>
            <p style={{ margin: "0 0 8px", fontWeight: 600, color: "#7a271a", fontSize: 14 }}>
              Access denied. Your IP address is not authorized to access this administrative resource.
            </p>
            <p style={{ margin: "0 0 6px", fontSize: 13 }}>
              Your IP address: <span className="mono" style={{ background: "#fff", padding: "2px 7px", borderRadius: 6 }}>{ipBlock.ip || "could not be detected"}</span>
            </p>
            {ipBlock.referenceId && <p style={{ margin: "0 0 6px", fontSize: 12, color: "#8a5a50" }}>Reference ID: {ipBlock.referenceId}</p>}
            <p style={{ margin: 0, fontSize: 12, color: "#8a5a50" }}>
              If your approved IP changed, a Super Admin on an approved IP can approve the new address in
              Security &amp; Admins → IP Access Control. There is no public bypass.
            </p>
          </div>
        )}

        {checking ? (
          <div style={{ textAlign: "center", padding: "28px 0" }}>
            <Spinner size={28} />
            <p className="muted" style={{ marginTop: 10 }}>Checking session…</p>
          </div>
        ) : totp ? (
          <form onSubmit={onTotpSubmit}>
            <div className="field">
              <label htmlFor="adminTotp">Authenticator code</label>
              <input
                id="adminTotp"
                className="input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                placeholder="6-digit code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <button type="submit" className="btn block" disabled={totpBusy || code.length !== 6}>
              {totpBusy ? <><Spinner size={16} /> Verifying…</> : "Verify & open panel"}
            </button>
            <p style={{ textAlign: "right", margin: "10px 0 0" }}>
              <button
                type="button"
                className="auth-link"
                onClick={async () => {
                  const sb = supabaseBrowser();
                  if (sb) await sb.auth.signOut().catch(() => {});
                  setTotp(null);
                  setCode("");
                }}
              >
                Use a different account
              </button>
            </p>
          </form>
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
