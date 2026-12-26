"use client";
// Reprint page — customers can re-download / reprint a purchased NIN slip
// at any time. Look up with the purchase reference + the NIN used, or (when
// signed in) pick from your own purchased slips. The archived provider PDF
// is served via a short-lived signed URL; no new provider charge is made.
import { useEffect, useState } from "react";
import SiteHeader from "@/components/SiteHeader";
import { supabaseBrowser } from "@/lib/supabase";

const formatNgn = (n: number) => `₦${Number(n || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = (x: any) => (x ? new Date(x).toLocaleString("en-NG") : "—");

async function authHeaders(): Promise<Record<string, string>> {
  try {
    const sb = supabaseBrowser();
    if (!sb) return {};
    const { data } = await sb.auth.getSession();
    const t = data.session?.access_token;
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

export default function ReprintPage() {
  const [reference, setReference] = useState("");
  const [nin, setNin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const [mySlips, setMySlips] = useState<any[] | null>(null);
  const [reprintBusy, setReprintBusy] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const headers = await authHeaders();
      if (!headers.Authorization) return;
      try {
        const res = await fetch("/api/id-verify/my-slips", { headers });
        const data = await res.json().catch(() => ({}));
        if (res.ok) setMySlips(Array.isArray(data.slips) ? data.slips : []);
      } catch { /* logged-out view still works via manual lookup */ }
    })();
  }, []);

  async function lookup(ref: string, idNumber?: string) {
    setError(null);
    setBusy(true);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/id-verify/reprint", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ reference: ref, idNumber: idNumber || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not find that slip. Please check your details and try again.");
      setResult(data);
    } catch (e: any) {
      setResult(null);
      setError(e?.message || "Could not find that slip. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function onLookup(e: React.FormEvent) {
    e.preventDefault();
    await lookup(reference.trim().toUpperCase(), nin.replace(/\D/g, ""));
  }

  async function onMine(slip: any) {
    setReprintBusy(slip.reference);
    await lookup(slip.reference);
    setReprintBusy(null);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Fallback for slips without an archived PDF: print the OnePlug slip
  // generated from the stored verified record.
  async function printRecord(r: any) {
    const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const rec = r.record || {};
    const digits = nin.replace(/\D/g, "");
    const rows: [string, any][] = [
      ["Surname", rec.lastName], ["First Name", rec.firstName], ["Middle Name", rec.middleName],
      ["Gender", rec.gender], ["Date of Birth", rec.dob], ["Phone", rec.phone],
      ["Address", rec.address], ["State", rec.state], ["LGA", rec.lga],
      ["NIN", digits || undefined], ["Slip Type", r.slipLabel],
      ["Reference", r.reference], ["Purchased", fmtDate(r.createdAt)],
      ["Generated", new Date().toLocaleString("en-NG")],
    ];
    const rowHtml = (label: string, v: any) =>
      `<tr><td style="padding:7px 12px;border:1px solid #e5e9e4;color:#5b6b60;font-size:13px;width:170px;background:#f7faf8">${esc(label)}</td><td style="padding:7px 12px;border:1px solid #e5e9e4;font-size:13px;color:#12261c;font-weight:600">${esc(v)}</td></tr>`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>OnePlug NIN Slip — ${esc(r.reference || "")}</title>
<style>@page{margin:14mm}body{font-family:Inter,-apple-system,'Segoe UI',Roboto,sans-serif;margin:0;color:#12261c}.card{max-width:680px;margin:0 auto;border:1.5px solid #dce5dc;border-radius:14px;overflow:hidden}.head{padding:22px 26px 14px;display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #009E49}h1{font-size:19px;margin:14px 0 2px}.sub{color:#5b6b60;font-size:13px;margin:0 0 14px}table{border-collapse:collapse;width:100%}.foot{padding:12px 26px 20px;color:#5b6b60;font-size:11.5px;line-height:1.6}</style></head>
<body><div class="card">
<div class="head"><img src="__LOGO_URL__" alt="OnePlug" style="height:38px;width:auto"><span style="background:#e6f5ec;color:#067a3d;font-size:12px;font-weight:700;padding:5px 12px;border-radius:999px">REPRINT</span></div>
<div style="padding:4px 26px 0"><h1>National Identification Number Slip</h1><p class="sub">${esc(r.slipLabel || "NIN verification")} — reprinted from your OnePlug purchase.</p>
<table>${rows.filter(([, v]) => v).map(([k, v]) => rowHtml(k, v)).join("")}</table></div>
<div class="foot">This is a computer-generated copy of the verified NIN record, issued by OnePlug after a successful verification payment. Please keep it safe and do not share your NIN publicly. Generated ${esc(new Date().toLocaleString("en-NG"))}.</div>
</div><script>var done=false;function doPrint(){if(done)return;done=true;setTimeout(function(){window.print()},60)}var im=document.querySelector('img');if(im&&!im.complete){im.addEventListener('load',doPrint);im.addEventListener('error',doPrint);setTimeout(doPrint,1800)}else{doPrint()}<\\/script></body></html>`;
    const w = window.open("", "_blank");
    if (!w) return;
    let logoUrl = `${window.location.origin}/branding/logo-green.png`;
    try {
      const blob = await (await fetch("/branding/logo-green.png")).blob();
      logoUrl = URL.createObjectURL(blob);
    } catch { /* fall back to the direct URL */ }
    w.document.write(html.replace("__LOGO_URL__", logoUrl));
    w.document.close();
  }

  return (
    <>
      <SiteHeader />
      <main className="wrap" style={{ maxWidth: 640, margin: "0 auto", padding: "28px 16px 64px" }}>
        <h1 style={{ fontSize: 24, margin: "4px 0 6px" }}>Reprint your NIN slip</h1>
        <p className="muted small" style={{ lineHeight: 1.65, marginBottom: 18 }}>
          Lost your downloaded slip? Your PDF is stored securely after purchase — look it up with your
          purchase reference and the NIN you used, then download or print it again. No extra charge.
        </p>

        {error && <div className="alert error">{error}</div>}

        {result && (
          <div style={{ border: "1.5px solid #dce5dc", borderRadius: 14, padding: 18, marginBottom: 18, background: "#fbfdfb" }}>
            <div className="alert success" style={{ marginTop: 0 }}>
              Slip found — {result.slipLabel || "NIN Slip"} · {formatNgn(Number(result.amount || 0))}
            </div>
            <div className="summary-row"><span>Reference</span><span style={{ fontSize: ".72rem" }}>{result.reference}</span></div>
            <div className="summary-row"><span>Purchased</span><span>{fmtDate(result.createdAt)}</span></div>
            {result.downloadUrl ? (
              <>
                <a className="btn block" style={{ marginTop: 14, textDecoration: "none", textAlign: "center" }} href={result.downloadUrl} download={result.fileName || "nin-slip.pdf"}>
                  Download slip (PDF)
                </a>
                <a className="btn ghost block" style={{ marginTop: 10, textDecoration: "none", textAlign: "center" }} href={result.downloadUrl} target="_blank" rel="noreferrer">
                  Open / Print PDF
                </a>
              </>
            ) : result.slipUrl ? (
              <a className="btn block" style={{ marginTop: 14, textDecoration: "none", textAlign: "center" }} href={result.slipUrl} target="_blank" rel="noreferrer">
                View official slip
              </a>
            ) : result.record ? (
              <button type="button" className="btn block" style={{ marginTop: 14 }} onClick={() => void printRecord(result)}>
                Print slip
              </button>
            ) : null}
          </div>
        )}

        <form onSubmit={onLookup} style={{ border: "1.5px solid #dce5dc", borderRadius: 14, padding: 18, marginBottom: 18 }}>
          <div className="field">
            <label>Purchase Reference</label>
            <input className="input" required value={reference} onChange={(e) => setReference(e.target.value)} placeholder="PLUG-NINSLIP-…" autoComplete="off" />
            <div className="hint">Shown on your successful purchase screen.</div>
          </div>
          <div className="field">
            <label>NIN Used for the Purchase</label>
            <input className="input" required inputMode="numeric" maxLength={11} value={nin} onChange={(e) => setNin(e.target.value.replace(/\D/g, ""))} placeholder="Enter 11-digit NIN" autoComplete="off" />
          </div>
          <button className="btn block" disabled={busy}>{busy ? "Looking up…" : "Find my slip"}</button>
        </form>

        {mySlips !== null && (
          <div style={{ border: "1.5px solid #dce5dc", borderRadius: 14, padding: 18 }}>
            <h2 style={{ fontSize: 17, margin: "0 0 12px" }}>Your purchased slips</h2>
            {mySlips.length === 0 ? (
              <p className="muted small" style={{ lineHeight: 1.6 }}>
                No purchased slips yet. Buy a NIN slip from your dashboard and it will appear here for reprinting.
              </p>
            ) : (
              mySlips.map((s: any) => (
                <div key={s.reference} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 0", borderTop: "1px solid #eef1ee" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{s.slipLabel || "NIN Slip"}</div>
                    <div className="muted small" style={{ fontSize: 12 }}>{fmtDate(s.createdAt)} · {formatNgn(s.amount)}</div>
                    <div className="muted" style={{ fontSize: 11, wordBreak: "break-all" }}>{s.reference}</div>
                  </div>
                  <button type="button" className="btn sm" disabled={reprintBusy === s.reference} onClick={() => void onMine(s)}>
                    {reprintBusy === s.reference ? "…" : "Reprint"}
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        <p className="muted small" style={{ marginTop: 18, lineHeight: 1.6 }}>
          Haven&apos;t bought a slip yet?{" "}
          <a href="/dashboard" style={{ color: "#009E49", fontWeight: 700 }}>Buy one from your dashboard</a> — you can reprint it here anytime.
        </p>
      </main>
    </>
  );
}
