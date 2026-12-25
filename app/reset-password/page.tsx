"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser, setRememberMe } from "@/lib/supabase";
import { Spinner } from "@/components/Loading";
import { Lock } from "lucide-react";

function LockIconBox() {
  return (
    <div className="verify-icon-box">
      <Lock size={25} color="#ffffff" strokeWidth={2} />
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
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function focusInput(i: number) {
    const el = inputsRef.current[i];
    if (el) { el.focus(); el.select(); }
  }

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

  useEffect(() => {
    if (stage !== "code") return;
    const t = setTimeout(() => focusInput(0), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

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
        const invalid = /expired|invalid/i.test(error.message || "");
        setError(invalid
          ? "That code is invalid or has expired. Request a new reset email and try the latest code."
          : error.message || "Could not verify that code. Please try again.");
        setBusy(false);
        if (invalid) {
          setDigits(Array(6).fill(""));
          setTimeout(() => focusInput(0), 50);
        }
        return;
      }
      setDigits(Array(6).fill(""));
      setStage("password");
      setBusy(false);
    } catch (err: any) {
      setError(err?.message || "Could not verify that code. Please try again.");
      setBusy(false);
    }
  }

  function applyNext(next: string[]) {
    setDigits(next);
    const joined = next.join("");
    if (joined.length === 6) void verifyCode(joined);
  }

  function handleChange(i: number, raw: string) {
    if (busy) return;
    const incoming = raw.replace(/\D/g, "");
    if (incoming.length === 0) {
      const next = [...digits];
      next[i] = "";
      setDigits(next);
      return;
    }
    if (incoming.length > 1) {
      const next = [...digits];
      let pos = i;
      for (const ch of incoming) {
        if (pos >= 6) break;
        next[pos++] = ch;
      }
      applyNext(next);
      if (next.join("").length < 6) focusInput(Math.min(pos, 5));
      return;
    }
    const next = [...digits];
    next[i] = incoming;
    applyNext(next);
    if (i < 5) focusInput(i + 1);
  }

  function handleKeyDown(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[i] && i > 0) {
      e.preventDefault();
      focusInput(i - 1);
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    if (busy) return;
    const text = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6);
    if (!text) return;
    const next = Array.from({ length: 6 }, (_, idx) => text[idx] || "");
    applyNext(next);
    if (text.length < 6) focusInput(Math.min(text.length, 5));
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

        <div className="verify-icon" aria-hidden="true">
          <LockIconBox />
        </div>

        {stage === "code" ? (
          <>
            <h1 className="verify-heading">Reset password</h1>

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

            <form className="verify-form" onSubmit={(e) => { e.preventDefault(); void verifyCode(digits.join("")); }}>
              <div className="verify-otp" role="group" aria-label="Reset code">
                {digits.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => { inputsRef.current[i] = el; }}
                    className={`verify-otp-input${d ? " filled" : ""}`}
                    value={d}
                    onChange={(e) => handleChange(i, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(i, e)}
                    onPaste={handlePaste}
                    inputMode="numeric"
                    autoComplete={i === 0 ? "one-time-code" : "off"}
                    aria-label={`Digit ${i + 1}`}
                    disabled={busy}
                  />
                ))}
              </div>
              <button className="verify-btn-primary" type="submit" disabled={busy || digits.join("").length < 6}>
                {busy ? <><Spinner size={16} /> Verifying…</> : "Verify"}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="verify-heading">Set new password</h1>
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
