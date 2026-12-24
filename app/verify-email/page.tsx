"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser, setRememberMe } from "@/lib/supabase";
import { SITE_NAME } from "@/lib/site";
import { IconArrowRight } from "@/components/icons";
import { Spinner } from "@/components/Loading";
import ErrorPopup from "@/components/ErrorPopup";

const CODE_LEN = 8;

export default function VerifyEmailPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verifyOtpCode(codeToUse: string) {
    if (busy) return;
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }
    if (!new RegExp(`^\\d{${CODE_LEN}}$`).test(codeToUse.trim())) {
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
        token: codeToUse.trim(),
        type: "signup",
      });
      if (error) {
        setError(/expired|invalid/i.test(error.message || "")
          ? "That code is invalid or has expired. Resend a new code below and try again."
          : error.message || "Could not verify your email. Please try again.");
        setBusy(false);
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

  function onCodeChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value.replace(/\D/g, "").slice(0, CODE_LEN);
    setCode(v);
    if (v.length === CODE_LEN) void verifyOtpCode(v);
  }

  async function resendCode() {
    if (resendBusy) return;
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }
    setResendBusy(true);
    try {
      const sb = supabaseBrowser();
      if (!sb) throw new Error("Accounts are not configured on this site yet.");
      const { error } = await sb.auth.resend({ type: "signup", email: email.trim() });
      if (error) throw error;
      try { sessionStorage.setItem("1plug_pending_email", email.trim()); } catch {}
      setNotice("A new verification code has been sent to your email.");
    } catch (err: any) {
      setError(err?.message || "Could not resend the code. Please try again.");
    } finally {
      setResendBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <img src="/branding/logo-green.png" alt="1PLUG" style={{ height: 44, width: "auto", display: "block" }} />
        </div>

        <h1>Check Your Email</h1>
        {error && <ErrorPopup message={error} onClose={() => setError(null)} />}
        {notice && <div className="alert success">{notice}</div>}

        <p style={{ color: "#5b6b82", fontSize: 15, lineHeight: 1.55, margin: "0 0 18px" }}>
          We sent an {CODE_LEN}-digit verification code to your email. Enter the code below to
          confirm your email address and finish signing up.
        </p>

        <form onSubmit={(e) => { e.preventDefault(); void verifyOtpCode(code); }}>
          <div className="field">
            <label htmlFor="email">Email Address</label>
            <input
              id="email" type="email" className="input" required value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email address" autoComplete="email"
            />
          </div>
          <div className="field">
            <label htmlFor="code">Verification Code</label>
            <input
              id="code" className="input" required inputMode="numeric" autoComplete="one-time-code"
              maxLength={CODE_LEN} value={code} onChange={onCodeChange}
              placeholder={`Enter ${CODE_LEN}-digit code`}
              style={{ letterSpacing: 4, fontSize: 18, textAlign: "center" }}
            />
            <div className="auth-hint">The code expires in 1 hour. If you don&apos;t see the email, check spam or promotions.</div>
          </div>

          <button className="btn-auth" disabled={busy} type="submit">
            {busy ? <><Spinner size={17} /> Please wait</> : <>Verify &amp; Continue <IconArrowRight size={19} /></>}
          </button>
        </form>

        <p className="auth-switch">
          Didn&apos;t get the code?{" "}
          <button type="button" className="auth-link" onClick={() => void resendCode()} disabled={resendBusy}>
            {resendBusy ? "Sending…" : "Resend code"}
          </button>
        </p>
        <p className="auth-switch">
          Already confirmed? <a className="auth-link" href="/login">Sign In</a>
          {" · "}
          <a className="auth-link" href="/register">Use a different email</a>
        </p>

        <p className="auth-foot">© {new Date().getFullYear()} {SITE_NAME}. All rights reserved.</p>
      </div>
    </div>
  );
}
