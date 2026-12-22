"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser, setRememberMe } from "@/lib/supabase";
import { SITE_NAME } from "@/lib/site";
import { IconArrowRight, IconEye, IconEyeOff } from "@/components/icons";
import { Spinner } from "@/components/Loading";
import ErrorPopup from "@/components/ErrorPopup";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const isRegister = mode === "register";
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [referral, setReferral] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [remember, setRemember] = useState(true);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [pinStep, setPinStep] = useState(false);
  const [txPin, setTxPin] = useState("");
  const [txPinConfirm, setTxPinConfirm] = useState("");

  useEffect(() => {
    if (isRegister) {
      const ref = new URLSearchParams(window.location.search).get("ref");
      if (ref) setReferral(ref);
    } else if (window.location.hash.includes("recovery")) {
      // Arrived from a "Forgot Password" email link — show set-new-password.
      setResetting(true);
    }
  }, [isRegister]);

  const eyeBtn = (show: boolean, toggle: () => void, label: string) => (
    <button type="button" className="pw-eye" onClick={toggle} aria-label={label}>
      {show ? <IconEyeOff size={19} /> : <IconEye size={19} />}
    </button>
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (isRegister) {
      if (password.length < 8) {
        setError("Password must be at least 8 characters (e.g. musa1234).");
        return;
      }
      if (password !== confirm) {
        setError("Passwords do not match. Please enter the same password twice.");
        return;
      }
      if (!agree) {
        setError("Please agree to the Terms & Conditions and Privacy Policy to create your account.");
        return;
      }
    }
    setBusy(true);
    try {
      const sb = supabaseBrowser();
      if (!sb) throw new Error("Accounts are not configured on this site yet. Please try again later.");
      setRememberMe(isRegister ? true : remember);
      if (isRegister) {
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              phone,
              username: username.trim() || undefined,
              address: address.trim() || undefined,
              referrer: referral.trim() || undefined,
            },
          },
        });
        if (error) throw error;
        if (!data.session) {
          // Email confirmation is ON in this Supabase project.
          setNotice("Account created. Please check your email to confirm, then log in.");
          setBusy(false);
          return;
        }
        // Account created and signed in — let the user set their
        // transaction PIN immediately, before entering the dashboard.
        setPinStep(true);
        setBusy(false);
        return;
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      // Soft navigation: a full page reload would drop an in-memory-only
      // session in browsers/webviews where web storage is blocked.
      router.replace("/dashboard");
    } catch (err: any) {
      setError(err?.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submitTxPin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!/^\d{4}$/.test(txPin)) {
      setError("Your transaction PIN must be exactly 4 digits.");
      return;
    }
    if (txPin !== txPinConfirm) {
      setError("Transaction PINs do not match. Please enter the same PIN twice.");
      return;
    }
    setBusy(true);
    try {
      const sb = supabaseBrowser();
      if (!sb) throw new Error("Accounts are not configured on this site yet. Please try again later.");
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session has expired. Please sign in, then set your PIN in Profile → Change PIN.");
      const res = await fetch("/api/profile/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "set", newPin: txPin }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Already set (e.g. double submit) — continue into the dashboard.
        if (String(body.error || "").includes("already set")) { router.replace("/dashboard"); return; }
        throw new Error(body.error || "Could not set your transaction PIN. Please try again.");
      }
      router.replace("/dashboard");
    } catch (err: any) {
      setError(err?.message || "Could not set your transaction PIN. Please try again.");
      setBusy(false);
    }
  }

  function skipTxPin() {
    router.replace("/dashboard");
  }

  async function forgotPassword() {
    setError(null);
    setNotice(null);
    const sb = supabaseBrowser();
    if (!sb) {
      setError("Accounts are not configured on this site yet.");
      return;
    }
    if (!email.trim()) {
      setError("Enter your email address above, then tap Forgot Password.");
      return;
    }
    try {
      const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) throw error;
      setNotice("Password reset email sent. Check your inbox and follow the link to set a new password.");
    } catch (err: any) {
      setError(err?.message || "Could not send the reset email. Please try again.");
    }
  }

  async function submitReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters (e.g. musa1234).");
      return;
    }
    setBusy(true);
    try {
      const sb = supabaseBrowser();
      if (!sb) throw new Error("Accounts are not configured on this site yet.");
      const { error } = await sb.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNotice("Password updated — taking you to your dashboard…");
      window.history.replaceState({}, "", "/login");
      setTimeout(() => {
        router.replace("/dashboard");
      }, 900);
    } catch (err: any) {
      setError(err?.message || "Could not update your password. The reset link may have expired — request a new one.");
      setBusy(false);
    }
  }

  function cancelReset() {
    setResetting(false);
    setNewPassword("");
    setError(null);
    setNotice(null);
    window.history.replaceState({}, "", "/login");
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <img src="/branding/logo-green.png" alt="1PLUG" style={{ height: 44, width: "auto", display: "block" }} />
        </div>

        {pinStep ? (
          <>
            <h1>Set Your Transaction PIN</h1>
            <p className="auth-sub">Your account has been created. Create a 4-digit transaction PIN for extra protection on your wallet.</p>
            {error && <ErrorPopup message={error} onClose={() => setError(null)} />}
            {notice && <div className="alert success">{notice}</div>}
            <form onSubmit={submitTxPin}>
              <div className="field">
                <label htmlFor="txPin">Transaction PIN</label>
                <input
                  id="txPin" className="input" required inputMode="numeric" maxLength={4}
                  type="password" value={txPin}
                  onChange={(e) => setTxPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="Enter 4-digit PIN" autoComplete="new-password"
                />
                <div className="auth-hint">Exactly 4 digits. Do not share it with anyone.</div>
              </div>
              <div className="field">
                <label htmlFor="txPinConfirm">Confirm Transaction PIN</label>
                <input
                  id="txPinConfirm" className="input" required inputMode="numeric" maxLength={4}
                  type="password" value={txPinConfirm}
                  onChange={(e) => setTxPinConfirm(e.target.value.replace(/\D/g, ""))}
                  placeholder="Confirm 4-digit PIN" autoComplete="new-password"
                />
                <div className="auth-hint">Enter the same PIN as before</div>
              </div>
              <button className="btn-auth" disabled={busy} type="submit">
                {busy ? <><Spinner size={17} /> Please wait</> : <>Set PIN &amp; Continue <IconArrowRight size={19} /></>}
              </button>
            </form>
            <p className="auth-switch">
              <button type="button" className="auth-link" onClick={skipTxPin}>Skip for now</button>
            </p>
            <p className="auth-switch" style={{ marginTop: 0 }}>You can set or change your PIN anytime in Profile → Change PIN.</p>
          </>
        ) : resetting ? (
          <>
            <h1>Set New Password</h1>
            <p className="auth-sub">Choose a new password for your account.</p>
            {error && <ErrorPopup message={error} onClose={() => setError(null)} />}
            {notice && <div className="alert success">{notice}</div>}
            <form onSubmit={submitReset}>
              <div className="field">
                <label htmlFor="newPassword">New Password</label>
                <div className="pw-wrap">
                  <input
                    id="newPassword" className="input" required minLength={8}
                    type={showNewPw ? "text" : "password"} value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password" autoComplete="new-password"
                  />
                  {eyeBtn(showNewPw, () => setShowNewPw((s) => !s), showNewPw ? "Hide password" : "Show password")}
                </div>
                <div className="auth-hint">Minimum 8 characters (e.g. musa1234)</div>
              </div>
              <button className="btn-auth" disabled={busy} type="submit">
                {busy ? <><Spinner size={17} /> Please wait</> : <>Set New Password <IconArrowRight size={19} /></>}
              </button>
            </form>
            <p className="auth-switch">
              <button type="button" className="auth-link" onClick={cancelReset}>Back to sign in</button>
            </p>
          </>
        ) : (
          <>
            <h1>{isRegister ? "Create Account" : "Welcome Back!"}</h1>
            <p className="auth-sub">
              {isRegister
                ? `Join thousands of users on ${SITE_NAME}`
                : "Sign in to your account to continue"}
            </p>

            {error && <ErrorPopup message={error} onClose={() => setError(null)} />}
            {notice && <div className="alert success">{notice}</div>}

            <form onSubmit={submit}>
              {isRegister && (
                <>
                  <div className="field">
                    <label htmlFor="fullName">Full Name</label>
                    <input id="fullName" className="input" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Enter your full name" autoComplete="name" />
                  </div>
                  <div className="field">
                    <label htmlFor="username">Username</label>
                    <input id="username" className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Choose a username" autoComplete="username" />
                  </div>
                </>
              )}
              <div className="field">
                <label htmlFor="email">Email</label>
                <input id="email" type="email" className="input" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email address" autoComplete="email" />
              </div>
              {isRegister && (
                <>
                  <div className="field">
                    <label htmlFor="phone">Phone</label>
                    <input id="phone" className="input" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Enter your phone number" inputMode="tel" autoComplete="tel" />
                    <div className="auth-hint">(e.g. 08031234567) — no need for +234</div>
                  </div>
                  <div className="field">
                    <label htmlFor="address">Address</label>
                    <input id="address" className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Enter your address" autoComplete="street-address" />
                  </div>
                  <div className="field">
                    <label htmlFor="referral">Referral username [optional]</label>
                    <input id="referral" className="input" value={referral} onChange={(e) => setReferral(e.target.value)} placeholder="Referral code or ID" />
                    <div className="auth-hint">Leave blank if no referral</div>
                  </div>
                </>
              )}
              <div className="field">
                <label htmlFor="password">Password</label>
                <div className="pw-wrap">
                  <input
                    id="password" className="input" required minLength={isRegister ? 8 : 6}
                    type={showPw ? "text" : "password"} value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password" autoComplete={isRegister ? "new-password" : "current-password"}
                  />
                  {eyeBtn(showPw, () => setShowPw((s) => !s), showPw ? "Hide password" : "Show password")}
                </div>
                {isRegister && <div className="auth-hint">Minimum 8 characters (e.g. musa1234)</div>}
              </div>
              {isRegister && (
                <div className="field">
                  <label htmlFor="confirm">Confirm Password</label>
                  <div className="pw-wrap">
                    <input
                      id="confirm" className="input" required
                      type={showConfirm ? "text" : "password"} value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      placeholder="Confirm your password" autoComplete="new-password"
                    />
                    {eyeBtn(showConfirm, () => setShowConfirm((s) => !s), showConfirm ? "Hide password" : "Show password")}
                  </div>
                  <div className="auth-hint">Enter the same password as before</div>
                </div>
              )}

              {!isRegister && (
                <div className="auth-row">
                  <label className="auth-check">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                    Keep me logged in
                  </label>
                  <button type="button" className="auth-link" onClick={forgotPassword}>Forgot Password?</button>
                </div>
              )}
              {isRegister && (
                <div className="auth-row" style={{ justifyContent: "flex-start" }}>
                  <label className="auth-check auth-terms">
                    <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                    <span>
                      I agree to the <a className="auth-link" href="/terms" target="_blank" rel="noreferrer">Terms &amp; Conditions</a> and{" "}
                      <a className="auth-link" href="/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>
                    </span>
                  </label>
                </div>
              )}

              <button className="btn-auth" disabled={busy} type="submit">
                {busy ? <><Spinner size={17} /> Please wait</> : <>{isRegister ? "Create Account" : "Sign In"} <IconArrowRight size={19} /></>}
              </button>
            </form>

            <p className="auth-switch">
              {isRegister ? (
                <>Already have an account? <a className="auth-link" href="/login">Sign In</a></>
              ) : (
                <>Don&apos;t have an account? <a className="auth-link" href="/register">Sign Up Now</a></>
              )}
            </p>
          </>
        )}

        <p className="auth-foot">© {new Date().getFullYear()} {SITE_NAME}. All rights reserved.</p>
      </div>
    </div>
  );
}
