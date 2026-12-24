"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser, setRememberMe } from "@/lib/supabase";
import { IconArrowRight } from "@/components/icons";
import { Spinner } from "@/components/Loading";

const CODE_LEN = 6;

function MailIcon({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m3.5 7 8.5 6 8.5-6" />
    </svg>
  );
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
  const [secondsLeft, setSecondsLeft] = useState(60);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  function focusInput(i: number) {
    const el = inputsRef.current[i];
    if (el) { el.focus(); el.select(); }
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
      setSecondsLeft(60);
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
      <div className="verify-blob verify-blob-a" aria-hidden="true" />
      <div className="verify-blob verify-blob-b" aria-hidden="true" />

      <section className="verify-card">
        <img src="/branding/logo-green.png" alt="1PLUG" className="verify-logo" />

        <div className="verify-icon" aria-hidden="true">
          <MailIcon />
        </div>

        <h1 className="verify-title">Verify your email</h1>
        <p className="verify-sub">Enter the 6-digit code we sent you.</p>

        {email && !editingEmail ? (
          <div className="verify-chip">
            <MailIcon size={15} />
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
          <p className="verify-expiry">Code expires in 1 hour</p>

          <button className="verify-btn" type="submit" disabled={busy || digits.join("").length < CODE_LEN}>
            {busy ? <><Spinner size={17} /> Verifying…</> : <>Verify <IconArrowRight size={18} /></>}
          </button>
        </form>

        <p className="verify-resend">
          {secondsLeft > 0 ? (
            <span>Resend code in {secondsLeft}s</span>
          ) : (
            <button type="button" className="verify-resend-btn" onClick={() => void resendCode()} disabled={resendBusy}>
              {resendBusy ? "Sending…" : "Resend code"}
            </button>
          )}
        </p>
        <p className="verify-back">
          <a href="/login">Back to sign in</a>
        </p>
      </section>
    </main>
  );
}
