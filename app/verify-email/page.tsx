"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser, setRememberMe } from "@/lib/supabase";

const CODE_LEN = 6;
const RESEND_SECONDS = 300;

function VerifyMailIcon() {
  return (
    <svg width="88" height="88" viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <rect x="15" y="18" width="64" height="60" rx="15" fill="#55a24b" />
      <path d="M26 35.5 47 53.5 68 33.5" stroke="#ffffff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M27 65h40" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.55" />
      <polygon
        points="78,6 81.5,14.2 90.4,14.7 83.5,20.4 85.7,29 78,24.3 70.3,29 72.5,20.4 65.6,14.7 74.5,14.2"
        fill="#ffffff"
        stroke="#55a24b"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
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

function formatCountdown(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function VerifyEmailPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [editingEmail, setEditingEmail] = useState(false);
  const [digits, setDigits] = useState<string[]>(Array(CODE_LEN).fill(""));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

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
    try { stored = sessionStorage.getItem("1plug_pending_email") || ""; } catch {}
    if (q || stored) setEmail(q || stored);
    const sb = supabaseBrowser();
    if (sb) {
      sb.auth.getSession().then(({ data }) => {
        if (data.session) router.replace("/dashboard");
      }).catch(() => {});
    }
    const t = setTimeout(() => focusInput(0), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setInterval(() => setSecondsLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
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
    if (!new RegExp(`^\\d{${CODE_LEN}}$`).test(codeStr)) {
      setError(`Enter the ${CODE_LEN}-digit code from your email.`);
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
        type: "signup",
      });
      if (error) {
        const invalid = /expired|invalid/i.test(error.message || "");
        setError(invalid
          ? "That code is invalid or has expired. Resend a new code and try again."
          : error.message || "Could not verify your email. Please try again.");
        setBusy(false);
        if (invalid) {
          setDigits(Array(CODE_LEN).fill(""));
          setTimeout(() => focusInput(0), 50);
        }
        return;
      }
      try { sessionStorage.removeItem("1plug_pending_email"); } catch {}
      setNotice("Email confirmed — taking you to your dashboard…");
      setTimeout(() => router.replace("/dashboard"), 700);
    } catch (err: any) {
      setError(err?.message || "Could not verify your email. Please try again.");
      setBusy(false);
    }
  }

  function applyNext(next: string[]) {
    setDigits(next);
    const joined = next.join("");
    if (joined.length === CODE_LEN) void verifyCode(joined);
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
        if (pos >= CODE_LEN) break;
        next[pos++] = ch;
      }
      applyNext(next);
      if (next.join("").length < CODE_LEN) focusInput(Math.min(pos, CODE_LEN - 1));
      return;
    }
    const next = [...digits];
    next[i] = incoming;
    applyNext(next);
    if (i < CODE_LEN - 1) focusInput(i + 1);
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
    const text = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, CODE_LEN);
    if (!text) return;
    const next = Array.from({ length: CODE_LEN }, (_, idx) => text[idx] || "");
    applyNext(next);
    if (text.length < CODE_LEN) focusInput(Math.min(text.length, CODE_LEN - 1));
  }

  async function resendCode() {
    if (resendBusy || secondsLeft > 0) return;
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError("Enter your email address first.");
      setEditingEmail(true);
      return;
    }
    setResendBusy(true);
    try {
      const sb = supabaseBrowser();
      if (!sb) throw new Error("Accounts are not configured on this site yet.");
      const { error } = await sb.auth.resend({ type: "signup", email: email.trim() });
      if (error) throw error;
      try { sessionStorage.setItem("1plug_pending_email", email.trim()); } catch {}
      setNotice("New code sent.");
      setSecondsLeft(RESEND_SECONDS);
      setDigits(Array(CODE_LEN).fill(""));
      setTimeout(() => focusInput(0), 50);
    } catch (err: any) {
      setError(/rate|security|wait|second/i.test(err?.message || "")
        ? "Please wait a moment before requesting another code."
        : err?.message || "Could not resend the code. Please try again.");
    } finally {
      setResendBusy(false);
    }
  }

  return (
    <main className="verify-shell">
      <div className="verify-wrap">
        <button type="button" className="verify-back-arrow" onClick={goBack} aria-label="Go back">
          <BackArrowIcon />
        </button>

        <h1 className="verify-title">Verify Email</h1>

        <div className="verify-icon" aria-hidden="true">
          <VerifyMailIcon />
        </div>

        <h2 className="verify-heading">Verify Email</h2>

        {email && !editingEmail ? (
          <p className="verify-sub">
            6-digit One-Time-Password (OTP) is sent to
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
            <p className="verify-sub">6-digit One-Time-Password (OTP) is sent to</p>
            <input
              className="verify-email-input" type="email" value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address" aria-label="Email address" autoComplete="email"
            />
          </>
        )}

        <form onSubmit={(e) => { e.preventDefault(); void verifyCode(digits.join("")); }}>
          <div className="verify-otp" role="group" aria-label="Verification code">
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

          {error && <div className="verify-alert verify-alert-error" role="alert">{error}</div>}
          {notice && <div className="verify-alert verify-alert-success" role="status">{notice}</div>}
        </form>

        <p className="verify-resend">
          {secondsLeft > 0 ? (
            <span>Resend code in <strong>{formatCountdown(secondsLeft)}</strong></span>
          ) : (
            <button type="button" className="verify-resend-btn" onClick={() => void resendCode()} disabled={resendBusy}>
              {resendBusy ? "Sending…" : "Resend code"}
            </button>
          )}
        </p>
      </div>
    </main>
  );
}
