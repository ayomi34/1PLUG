"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser, setRememberMe } from "@/lib/supabase";
import { IconArrowRight } from "@/components/icons";
import { Spinner } from "@/components/Loading";

function LockIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.5" y="10.5" width="15" height="9.5" rx="2.5" />
      <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
      <circle cx="12" cy="15.2" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

function MailIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m3.5 7 8.5 6 8.5-6" />
    </svg>
  );
}

export default function ResetPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [editingEmail, setEditingEmail] = useState(false);
  const [stage, setStage] = useState<"code" | "password">("code");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("email");
    let stored = "";
    try { stored = sessionStorage.getItem("1plug_reset_email") || sessionStorage.getItem("1plug_pending_email") || ""; } catch {}
    if (q || stored) setEmail(q || stored);

    // Arrived via the emailed reset LINK (not the code path): Supabase
    // creates a recovery session from the URL hash. Jump straight to
    // "set new password" — no code entry needed on this device.
    const sb = supabaseBrowser();
    if (!sb) return;
    const { data: sub } = sb.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setStage("password");
        setError(null);
      }
    });
    if (window.location.hash.includes("access_token") || window.location.hash.includes("type=recovery")) {
      sb.auth.getSession().then(({ data }) => {
        if (data.session) setStage("password");
      });
    }
    return () => sub.subscription.unsubscribe();
  }, []);

  async function verifyCode(codeStr: string) {
    if (busy) return;
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError("Enter your email address first.");
      setEditingEmail(true);
      return;
    }
    if (!/^\d{6}$/.test(codeStr)) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    setBusy(true);
    try {
      const sb = supabaseBrowser();
      if (!sb) throw new Error("Accounts are not configured on this site yet.");
      setRememberMe(true);
      const { error } = await sb.auth.verifyOtp({
        email: email.trim(),
        token: codeStr,
        type: "recovery",
      });
      if (error) {
        setError(/expired|invalid/i.test(error.message || "")
          ? "That code is invalid or has expired. Request a new reset email and try the latest code."
          : error.message || "Could not verify that code. Please try again.");
        setBusy(false);
        return;
      }
      setCode("");
      setStage("password");
      setBusy(false);
    } catch (err: any) {
      setError(err?.message || "Could not verify that code. Please try again.");
      setBusy(false);
    }
  }

  function onCodeChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value.replace(/\D/g, "").slice(0, 6);
    setCode(v);
    if (v.length === 6) void verifyCode(v);
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      const sb = supabaseBrowser();
      if (!sb) throw new Error("Accounts are not configured on this site yet.");
      const { error } = await sb.auth.updateUser({ password: newPassword });
      if (error) throw error;
      try { sessionStorage.removeItem("1plug_reset_email"); } catch {}
      setNotice("Password updated — taking you to your dashboard…");
      setTimeout(() => router.replace("/dashboard"), 800);
    } catch (err: any) {
      setError(err?.message || "Could not update your password. Please try again.");
      setBusy(false);
    }
  }

  return (
    <main className="verify-shell">
      <div className="verify-blob verify-blob-a" aria-hidden="true" />
      <div className="verify-blob verify-blob-b" aria-hidden="true" />

      <section className="verify-card">
        <img src="/branding/logo-green.png" alt="1PLUG" className="verify-logo" />

        <div className="verify-icon" aria-hidden="true">
          <LockIcon />
        </div>

        {stage === "code" ? (
          <>
            <h1 className="verify-title">Reset password</h1>
            <p className="verify-sub">Enter the 6-digit code we sent you.</p>

            {email && !editingEmail ? (
              <div className="verify-chip">
                <MailIcon />
                <span>{email}</span>
                <button type="button" className="verify-chip-btn" onClick={() => setEditingEmail(true)}>
                  Change
                </button>
              </div>
            ) : (
              <input
                className="verify-email-input" type="email" value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address" aria-label="Email address" autoComplete="email"
              />
            )}

            {error && <div className="verify-alert verify-alert-error" role="alert">{error}</div>}
            {notice && <div className="verify-alert verify-alert-success" role="status">{notice}</div>}

            <form onSubmit={(e) => { e.preventDefault(); void verifyCode(code); }}>
              <input
                className="verify-email-input" type="text" required value={code}
                onChange={onCodeChange}
                placeholder="6-digit code" aria-label="Reset code"
                inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                disabled={busy}
                style={{ marginTop: 18, letterSpacing: 6, fontSize: 20, fontWeight: 800, textAlign: "center" }}
              />
              <p className="verify-expiry">Code expires in 1 hour</p>
              <button className="verify-btn" type="submit" disabled={busy || code.length < 6}>
                {busy ? <><Spinner size={17} /> Verifying…</> : <>Verify <IconArrowRight size={18} /></>}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="verify-title">Set new password</h1>
            <p className="verify-sub">Enter a new password for your account.</p>

            {error && <div className="verify-alert verify-alert-error" role="alert">{error}</div>}
            {notice && <div className="verify-alert verify-alert-success" role="status">{notice}</div>}

            <form onSubmit={submitPassword}>
              <input
                className="verify-email-input" type="password" required value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password" aria-label="New password" autoComplete="new-password"
                style={{ marginTop: 22, textAlign: "left" }}
              />
              <button className="verify-btn" type="submit" disabled={busy}>
                {busy ? <><Spinner size={17} /> Updating…</> : <>Set password <IconArrowRight size={18} /></>}
              </button>
            </form>
          </>
        )}

        <p className="verify-back">
          <a href="/login">Back to sign in</a>
        </p>
      </section>
    </main>
  );
}
