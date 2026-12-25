"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser, setRememberMe } from "@/lib/supabase";
import { Spinner } from "@/components/Loading";
import { Lock } from "lucide-react";

function LockIconBox() {
  return (
    <div className="verify-icon-box">
      <Lock size={30} color="#ffffff" strokeWidth={2} />
    </div>
  );
}

function BackArrowIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 12H5" />
      <path d="m11 18-6-6 6-6" />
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

  function goBack() {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/login");
  }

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
      <div className="verify-wrap">
        <button type="button" className="verify-back-arrow" onClick={goBack} aria-label="Go back">
          <BackArrowIcon />
        </button>

        <h1 className="verify-title">{stage === "code" ? "Reset password" : "Set new password"}</h1>

        <div className="verify-icon" aria-hidden="true">
          <LockIconBox />
        </div>

        {stage === "code" ? (
          <>
            <h2 className="verify-heading">Reset password</h2>

            {email && !editingEmail ? (
              <p className="verify-sub">
                Enter the 6-digit code we sent you to
                <br />
                <button
                  type="button"
                  className="verify-email-text"
                  onClick={() => setEditingEmail(true)}
                  title="Tap to change email"
                >
                  {email}
                </button>
              </p>
            ) : (
              <>
                <p className="verify-sub">Enter the 6-digit code we sent you.</p>
                <input
                  className="verify-input" type="email" value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address" aria-label="Email address" autoComplete="email"
                  style={{ marginTop: 14 }}
                />
              </>
            )}

            {error && <div className="verify-alert verify-alert-error" role="alert">{error}</div>}
            {notice && <div className="verify-alert verify-alert-success" role="status">{notice}</div>}

            <form className="verify-form" onSubmit={(e) => { e.preventDefault(); void verifyCode(code); }}>
              <input
                className="verify-input verify-code-input" type="text" required value={code}
                onChange={onCodeChange}
                placeholder="6-digit code" aria-label="Reset code"
                inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                disabled={busy}
              />
              <button className="verify-btn-primary" type="submit" disabled={busy || code.length < 6}>
                {busy ? <><Spinner size={16} /> Verifying…</> : "Verify"}
              </button>
            </form>
          </>
        ) : (
          <>
            <h2 className="verify-heading">Set new password</h2>
            <p className="verify-sub">Enter a new password for your account.</p>

            {error && <div className="verify-alert verify-alert-error" role="alert">{error}</div>}
            {notice && <div className="verify-alert verify-alert-success" role="status">{notice}</div>}

            <form className="verify-form" onSubmit={submitPassword}>
              <input
                className="verify-input" type="password" required value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password" aria-label="New password" autoComplete="new-password"
              />
              <button className="verify-btn-primary" type="submit" disabled={busy}>
                {busy ? <><Spinner size={16} /> Updating…</> : "Set password"}
              </button>
            </form>
          </>
        )}

        <p className="verify-link-row">
          <a href="/login">Back to sign in</a>
        </p>
      </div>
    </main>
  );
}
