"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser, setRememberMe } from "@/lib/supabase";
import { SITE_NAME } from "@/lib/site";
import { IconArrowRight, IconEye, IconEyeOff, IconFingerprint } from "@/components/icons";
import { browserSupportsWebAuthn, startAuthentication } from "@simplewebauthn/browser";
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
  const [bioBusy, setBioBusy] = useState(false);
  const [webAuthnOk, setWebAuthnOk] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => { try { setWebAuthnOk(browserSupportsWebAuthn()); } catch { setWebAuthnOk(false); } }, []);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const fn = () => setIsDesktop(mq.matches);
    fn();
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showResendConfirm, setShowResendConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [pinStep, setPinStep] = useState(false);
  const [txPin, setTxPin] = useState("");
  const [txPinConfirm, setTxPinConfirm] = useState("");

  useEffect(() => {
    if (isRegister) {
      const ref = new URLSearchParams(window.location.search).get("ref");
      if (ref) {
        const clean = ref.replace(/\D/g, "");
        setReferral(/^\d{8}$/.test(clean) ? clean : ref);
        try { localStorage.setItem("1plug_ref", ref); } catch {}
      }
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
    setShowResendConfirm(false);
    if (isRegister) {
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (password !== confirm) {
        setError("Passwords do not match.");
        return;
      }
      if (!agree) {
        setError("Agree to the Terms & Privacy Policy first.");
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
            emailRedirectTo: `${window.location.origin}/dashboard`,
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
          setShowResendConfirm(true);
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
        if (error) {
          if (/not confirmed/i.test(error.message || "")) {
            setShowResendConfirm(true);
            setNotice("Your email isn't confirmed yet. Check your inbox for the confirmation link, then sign in. No email below? Resend it here.");
            setBusy(false);
            return;
          }
          throw error;
        }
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

  async function biometricLogin() {
    if (bioBusy) return;
    const sb = supabaseBrowser();
    if (!sb) { setError("Something went wrong. Please try again."); return; }
    setError(null);
    setBioBusy(true);
    try {
      setRememberMe(remember);
      const oRes = await fetch("/api/webauthn/login/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: (email || "").trim() || undefined }),
      });
      const options = await oRes.json().catch(() => ({}));
      if (!oRes.ok) throw new Error(options.error || "Could not start biometric sign-in.");
      const assertion = await startAuthentication({ optionsJSON: options });
      const vRes = await fetch("/api/webauthn/login/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: assertion }),
      });
      const vData = await vRes.json().catch(() => ({}));
      if (!vRes.ok || !vData.tokenHash) throw new Error(vData.error || "Biometric sign-in failed.");
      const { error } = await sb.auth.verifyOtp({ token_hash: vData.tokenHash, type: "magiclink" });
      if (error) throw error;
      router.replace("/dashboard");
    } catch (err: any) {
      const cancelled = err?.name === "AbortError" || /cancel/i.test(String(err?.message || ""));
      setError(cancelled ? "Biometric sign-in cancelled. You can still use your password." : err?.message || "Biometric sign-in failed. Please try again.");
    } finally {
      setBioBusy(false);
    }
  }

  async function submitTxPin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!/^\d{4}$/.test(txPin)) {
      setError("PIN must be 4 digits.");
      return;
    }
    if (txPin !== txPinConfirm) {
      setError("PINs do not match.");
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
      setError("Enter your email first.");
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

  async function resendConfirmation() {
    setError(null);
    setNotice(null);
    const sb = supabaseBrowser();
    if (!sb) {
      setError("Accounts are not configured on this site yet.");
      return;
    }
    if (!email.trim()) {
      setError("Enter your email first.");
      return;
    }
    try {
      const { error } = await sb.auth.resend({
        type: "signup",
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/dashboard` },
      });
      if (error) throw error;
      setNotice("Confirmation email resent. Check your inbox and follow the link to finish signing up.");
    } catch (err: any) {
      setError(err?.message || "Could not resend the confirmation email. Please try again.");
    }
  }

  async function submitReset(e: React.FormEvent) {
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
                <div className="auth-hint">4 digits. Don’t share it.</div>
              </div>
              <div className="field">
                <label htmlFor="txPinConfirm">Confirm Transaction PIN</label>
                <input
                  id="txPinConfirm" className="input" required inputMode="numeric" maxLength={4}
                  type="password" value={txPinConfirm}
                  onChange={(e) => setTxPinConfirm(e.target.value.replace(/\D/g, ""))}
                  placeholder="Confirm 4-digit PIN" autoComplete="new-password"
                />
              </div>
              <button className="btn-auth" disabled={busy} type="submit">
                {busy ? <><Spinner size={17} /> Please wait</> : <>Set PIN &amp; Continue <IconArrowRight size={19} /></>}
              </button>
            </form>
            <p className="auth-switch">
              <button type="button" className="auth-link" onClick={skipTxPin}>Skip for now</button>
            </p>
          </>
        ) : resetting ? (
          <>
            <h1>Set New Password</h1>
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
                    <label htmlFor="referral">Referral ID [optional]</label>
                    <input id="referral" className="input" value={referral} onChange={(e) => setReferral(e.target.value.replace(/\s/g, ""))} placeholder="8-digit referral ID" />
                    <div className="auth-hint">Enter the 8-digit ID of the person who referred you — leave blank if none</div>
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
              {showResendConfirm && (
                <button type="button" className="btn-auth btn-bio" onClick={() => void resendConfirmation()}>
                  Resend confirmation email
                </button>
              )}
            </form>

            {!isRegister && webAuthnOk && !isDesktop && (
              <>
                <div className="auth-or"><span>or</span></div>
                <button type="button" className="btn-auth btn-bio" disabled={bioBusy || busy} onClick={() => void biometricLogin()}>
                  <IconFingerprint size={20} /> {bioBusy ? "Waiting for biometrics…" : "Sign in with biometrics"}
                </button>
              </>
            )}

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
