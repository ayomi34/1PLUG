"use client";

// Public PayMe landing page: someone's personal payment QR/link
// (1plug.vercel.app/pay/12345678). Shows the recipient's first name so the
// payer can confirm who they're paying; if logged in, pays straight from
// the OnePlug wallet (PIN-verified); otherwise routes to login/register.

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase";
import { formatNgn } from "@/lib/site";

export default function PayMePage() {
  const params = useParams();
  const code = String(params?.code || "").replace(/\D/g, "");
  const [name, setName] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "missing" | "invalid">("loading");
  const [loggedIn, setLoggedIn] = useState(false);
  const [amount, setAmount] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!/^\d{8}$/.test(code)) {
      setState("invalid");
      return;
    }
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/public/payee?code=${encodeURIComponent(code)}`);
        const d = await r.json().catch(() => ({}));
        if (!alive) return;
        if (r.ok && d.ok) {
          setName(d.name || "OnePlug User");
          setState("ready");
        } else {
          setState("missing");
        }
      } catch {
        if (alive) setState("missing");
      }
      try {
        const sb = supabaseBrowser();
        if (sb) {
          const { data } = await sb.auth.getSession();
          if (alive) setLoggedIn(!!data.session);
        }
      } catch { /* logged-out view is fine */ }
    })();
    return () => { alive = false; };
  }, [code]);

  async function pay() {
    const amt = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(amt) || amt < 50) { setError("Enter an amount of ₦50 or more."); return; }
    if (!/^\d{4}$/.test(pin)) { setError("Enter your 4-digit transaction PIN."); return; }
    setBusy(true); setError(null);
    try {
      const sb = supabaseBrowser();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (sb) {
        const { data: sess } = await sb.auth.getSession();
        if (sess.session?.access_token) headers.Authorization = `Bearer ${sess.session.access_token}`;
      }
      const res = await fetch("/api/payme/transfer", {
        method: "POST",
        headers,
        body: JSON.stringify({
          code,
          amount: amt,
          pin,
          reference: `PLUG-PAYME-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) throw new Error(d.error || "Payment failed. Please try again.");
      setDone(`Sent ${formatNgn(amt)} to ${d.payee?.name || name}`);
      setPin("");
    } catch (e: any) {
      setError(e?.message || "Payment failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-page">
      <div className="app-col" style={{ maxWidth: 440 }}>
        <div style={{ textAlign: "center", padding: "22px 0 6px" }}>
          <img src="/branding/logo-green.png" alt="OnePlug" style={{ height: 30, width: "auto", display: "block", margin: "0 auto" }} />
        </div>

        <div className="card" style={{ marginTop: 14, padding: "22px 18px" }}>
          {state === "loading" && <p className="muted" style={{ textAlign: "center", margin: 0 }}>Finding your recipient…</p>}

          {state === "invalid" && (
            <div style={{ textAlign: "center" }}>
              <h2 style={{ marginTop: 0 }}>Invalid PayMe link</h2>
              <p className="muted small">This link doesn't contain a valid 8-digit PayMe code. Ask the recipient to share their PayMe QR again.</p>
              <a className="btn block" href="/" style={{ textDecoration: "none" }}>Go to OnePlug</a>
            </div>
          )}

          {state === "missing" && (
            <div style={{ textAlign: "center" }}>
              <h2 style={{ marginTop: 0 }}>Recipient not found</h2>
              <p className="muted small">We couldn't find a OnePlug user with that code. Double-check the code with the recipient.</p>
              <a className="btn block" href="/" style={{ textDecoration: "none" }}>Go to OnePlug</a>
            </div>
          )}

          {state === "ready" && done && (
            <div style={{ textAlign: "center" }}>
              <h2 style={{ marginTop: 0 }}>Payment sent</h2>
              <div className="alert success">{done}</div>
              <p className="muted small">The money is in their OnePlug wallet already. A receipt has been added to your transaction history.</p>
              <a className="btn block" href="/dashboard" style={{ textDecoration: "none" }}>Open my wallet</a>
            </div>
          )}

          {state === "ready" && !done && (
            <>
              <div style={{ textAlign: "center", marginBottom: 14 }}>
                <p className="muted small" style={{ margin: 0 }}>PayMe payment to</p>
                <h2 style={{ margin: "4px 0 0" }}>{name}</h2>
                <p className="muted small" style={{ margin: "4px 0 0", fontFamily: "monospace", letterSpacing: "0.14em" }}>{code}</p>
              </div>
              {error && <div className="alert error">{error}</div>}
              {loggedIn ? (
                <>
                  <label style={{ display: "block", fontSize: ".85rem", fontWeight: 600, margin: "10px 0 6px" }} htmlFor="payme-amount">Amount (₦)</label>
                  <input id="payme-amount" className="input" inputMode="decimal" placeholder="e.g. 500" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
                  <label style={{ display: "block", fontSize: ".85rem", fontWeight: 600, margin: "12px 0 6px" }} htmlFor="payme-pin">Your transaction PIN</label>
                  <input id="payme-pin" className="input" type="password" inputMode="numeric" maxLength={4} placeholder="4-digit PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") void pay(); }} />
                  <button type="button" className="btn block" disabled={busy} onClick={() => void pay()} style={{ marginTop: 14 }}>
                    {busy ? "Sending…" : `Pay ${name.split(/\s+/)[0]}`}
                  </button>
                  <p className="small muted" style={{ textAlign: "center", marginTop: 10 }}>Instant wallet transfer. Payments can't be reversed — double-check the name and amount.</p>
                </>
              ) : (
                <>
                  <p className="muted small" style={{ textAlign: "center" }}>Log in to pay {name} instantly from your OnePlug wallet.</p>
                  <a className="btn block" href="/login" style={{ textDecoration: "none" }}>Log in to pay</a>
                  <a className="btn ghost block" href="/register" style={{ textDecoration: "none", marginTop: 8 }}>New to OnePlug? Create a free account</a>
                </>
              )}
            </>
          )}
        </div>

        <p className="muted small" style={{ textAlign: "center", marginTop: 14 }}>
          PayMe by OnePlug — instant wallet payments with a scan.
        </p>
      </div>
    </div>
  );
}
