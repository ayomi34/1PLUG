"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase";
import { Spinner } from "@/components/Loading";
import { Lock, Mail } from "lucide-react";

function LockIconBox() {
  return (
    <div className="verify-icon-box">
      <Lock size={25} color="#ffffff" strokeWidth={2} />
    </div>
  );
}

function MailIconBox() {
  return (
    <div className="verify-icon-box">
      <Mail size={25} color="#ffffff" strokeWidth={2} />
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

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function goBack() {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/login");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }
    setBusy(true);
    try {
      const sb = supabaseBrowser();
      if (!sb) throw new Error("Accounts are not configured on this site yet.");
      const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      try { sessionStorage.setItem("1plug_reset_email", email.trim()); } catch {}
      setSentTo(email.trim());
    } catch (err: any) {
      setError(/rate|security|wait|second/i.test(err?.message || "")
        ? "Please wait a moment before requesting another email."
        : err?.message || "Could not send the reset email. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="verify-shell">
      <div className="verify-wrap">
        <button type="button" className="verify-back-arrow" onClick={goBack} aria-label="Go back">
          <BackArrowIcon />
        </button>

        <h1 className="verify-title">Forgot password</h1>

        {sentTo ? (
          <>
            <div className="verify-icon" aria-hidden="true">
              <MailIconBox />
            </div>
            <h2 className="verify-heading">Check your email</h2>
            <p className="verify-sub">
              We sent a password reset link to
              <br />
              <span className="verify-email-text">{sentTo}</span>
            </p>

            <button
              type="button"
              className="verify-btn-primary"
              onClick={() => router.replace(`/reset-password?email=${encodeURIComponent(sentTo)}`)}
            >
              Enter reset code
            </button>

            <p className="verify-link-row">
              <a href="/login">Back to sign in</a>
              {" · "}
              <button type="button" className="verify-inline-btn" onClick={() => { setSentTo(null); setError(null); }}>
                Use a different email
              </button>
            </p>
          </>
        ) : (
          <>
            <div className="verify-icon" aria-hidden="true">
              <LockIconBox />
            </div>
            <h2 className="verify-heading">Forgot password</h2>
            <p className="verify-sub">Enter your email and we&apos;ll send you a reset link.</p>

            {error && <div className="verify-alert verify-alert-error" role="alert">{error}</div>}

            <form className="verify-form" onSubmit={submit}>
              <input
                className="verify-input" type="email" required value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address" aria-label="Email address" autoComplete="email"
              />
              <button className="verify-btn-primary" type="submit" disabled={busy}>
                {busy ? <><Spinner size={16} /> Sending…</> : "Send reset link"}
              </button>
            </form>

            <p className="verify-link-row">
              <a href="/login">Back to sign in</a>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
