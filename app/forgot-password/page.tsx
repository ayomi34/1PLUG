"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase";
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

function MailIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m3.5 7 8.5 6 8.5-6" />
    </svg>
  );
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      <div className="verify-blob verify-blob-a" aria-hidden="true" />
      <div className="verify-blob verify-blob-b" aria-hidden="true" />

      <section className="verify-card">
        <img src="/branding/logo-green.png" alt="1PLUG" className="verify-logo" />

        {sentTo ? (
          <>
            <div className="verify-icon" aria-hidden="true">
              <MailIcon />
            </div>
            <h1 className="verify-title">Check your email</h1>
            <p className="verify-sub">We sent a password reset link to your email.</p>
            <div className="verify-chip">
              <MailIcon />
              <span>{sentTo}</span>
            </div>
            <button type="button" className="verify-btn" onClick={() => router.replace(`/reset-password?email=${encodeURIComponent(sentTo)}`)}>
              Enter reset code <IconArrowRight size={18} />
            </button>
            <p className="verify-back">
              <a href="/login">Back to sign in</a>
              {" · "}
              <button type="button" className="verify-resend-btn" onClick={() => { setSentTo(null); setError(null); }}>
                Use a different email
              </button>
            </p>
          </>
        ) : (
          <>
            <div className="verify-icon" aria-hidden="true">
              <LockIcon />
            </div>
            <h1 className="verify-title">Forgot password</h1>
            <p className="verify-sub">Enter your email and we&apos;ll send you a reset link.</p>

            {error && <div className="verify-alert verify-alert-error" role="alert">{error}</div>}

            <form onSubmit={submit}>
              <input
                className="verify-email-input" type="email" required value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address" aria-label="Email address" autoComplete="email"
                style={{ marginTop: 22 }}
              />
              <button className="verify-btn" type="submit" disabled={busy}>
                {busy ? <><Spinner size={17} /> Sending…</> : <>Send reset link <IconArrowRight size={18} /></>}
              </button>
            </form>

            <p className="verify-back">
              <a href="/login">Back to sign in</a>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
