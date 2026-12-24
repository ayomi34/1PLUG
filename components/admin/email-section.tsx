"use client";

import { useCallback, useEffect, useState } from "react";
import { Mail, RefreshCw, Send } from "lucide-react";
import { api, fmtDate, Pill, LoadingBlock, EmptyRow, type SectionProps } from "@/components/admin/shared";
import { formatNgn } from "@/lib/site";
import { Spinner } from "@/components/Loading";

const TEMPLATES: Array<{ name: string; subject: string; note: string }> = [
  { name: "Confirmation", subject: "Confirm your 1PLUG account", note: "6-digit code" },
  { name: "Password reset", subject: "Reset your 1PLUG password", note: "6-digit code + link" },
  { name: "Sign-in code", subject: "Your 1PLUG sign-in code", note: "6-digit code + link" },
  { name: "Invitation", subject: "You're invited to 1PLUG", note: "Accept link" },
  { name: "Email change", subject: "Confirm your new 1PLUG email", note: "Code + link" },
  { name: "Verification", subject: "Your 1PLUG verification code", note: "Re-authentication code" },
  { name: "Password changed", subject: "Your 1PLUG password was changed", note: "Security notice" },
  { name: "Email changed", subject: "Your 1PLUG email address was changed", note: "Security notice" },
];

export function EmailSection({ notify, fail }: SectionProps) {
  const [status, setStatus] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [failedCount, setFailedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [testTo, setTestTo] = useState("");
  const [testBusy, setTestBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, l] = await Promise.all([api("/api/admin/email"), api("/api/admin/email-log")]);
      setStatus(s);
      setTestTo((cur) => cur || s.meEmail || "");
      setLogs(l.logs || []);
      setFailedCount(l.failedCount || 0);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }, [fail]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendTest() {
    const to = testTo.trim();
    if (!to.includes("@")) return fail(new Error("Enter a valid email address first"));
    setTestBusy(true);
    try {
      await api("/api/admin/email", { method: "POST", body: JSON.stringify({ action: "test", to }) });
      notify(`Test email sent to ${to}`);
    } catch (e) {
      fail(e);
    } finally {
      setTestBusy(false);
    }
  }

  async function resend(reference: string) {
    setResendBusy(reference);
    try {
      const r = await api("/api/admin/email-log", {
        method: "POST",
        body: JSON.stringify({ action: "resend", reference }),
      });
      notify(`Deposit receipt resent to ${r.to || "user"}`);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setResendBusy(null);
    }
  }

  if (loading) return <div className="adm-card"><LoadingBlock label="Loading email…" /></div>;

  const smtpOk = !!status?.ok;
  const smtpPill = !status?.configured
    ? <Pill tone="warn">Not configured</Pill>
    : smtpOk
      ? <Pill tone="ok">Connected</Pill>
      : <Pill tone="bad">Connection failed</Pill>;

  return (
    <>
      <div className="adm-card">
        <h2><Mail size={16} style={{ verticalAlign: -2 }} /> Brevo SMTP</h2>
        <dl className="adm-kv">
          <dt>Status</dt>
          <dd>{smtpPill}</dd>
          <dt>From</dt>
          <dd>{status?.from || "—"}</dd>
          <dt>Server</dt>
          <dd>{status?.host ? `${status.host} (Brevo)` : "—"}</dd>
          {status?.error && (
            <>
              <dt>Error</dt>
              <dd style={{ color: "#b42318" }}>{status.error}</dd>
            </>
          )}
        </dl>
        <div className="adm-row" style={{ marginTop: 12 }}>
          <input
            className="input adm-grow"
            type="email"
            value={testTo}
            onChange={(e) => setTestTo(e.target.value)}
            placeholder="name@example.com"
            aria-label="Test email recipient"
          />
          <button type="button" className="btn adm-btn-sm" disabled={testBusy} onClick={sendTest}>
            {testBusy ? <Spinner size={14} /> : <Send size={14} />} Send test email
          </button>
          <button type="button" className="btn ghost adm-btn-sm" onClick={load}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        <p className="muted" style={{ fontSize: 11, marginTop: 8 }}>
          Sends a branded test message through the live Brevo SMTP connection used for confirmation, reset and deposit emails.
        </p>
      </div>

      <div className="adm-card">
        <h2>Deposit receipts</h2>
        <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
          Every wallet-deposit receipt email is logged here. {failedCount > 0 ? <b style={{ color: "#b42318" }}>{failedCount} of the last {logs.length} failed — resend them below.</b> : "No failures in the recent log."}
        </p>
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr><th>Date</th><th>User</th><th>Amount</th><th>Reference</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtDate(l.created_at)}</td>
                  <td>
                    <b>{l.userName || "—"}</b>
                    <div className="muted" style={{ fontSize: 11 }}>{l.userEmail || l.email}</div>
                    {l.accountId && <div className="muted" style={{ fontSize: 11 }}>Account ID: {l.accountId}</div>}
                  </td>
                  <td>{formatNgn(Number(l.amount || 0))}<div className="muted" style={{ fontSize: 11 }}>{l.source}</div></td>
                  <td style={{ fontFamily: "monospace", fontSize: 11 }}>{l.reference}</td>
                  <td>{l.status === "sent" ? <Pill tone="ok">Sent</Pill> : <Pill tone="bad">Failed</Pill>}</td>
                  <td>
                    <button
                      type="button"
                      className="btn ghost adm-btn-sm"
                      disabled={resendBusy === l.reference}
                      onClick={() => resend(l.reference)}
                    >
                      {resendBusy === l.reference ? <Spinner size={13} /> : <Send size={13} />} Resend
                    </button>
                  </td>
                </tr>
              ))}
              {logs.length === 0 && <EmptyRow colSpan={6}>No deposit receipts logged yet — new deposits will appear here.</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="adm-card">
        <h2>Email templates</h2>
        <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
          Stored in Supabase Auth (designs live in <span style={{ fontFamily: "monospace" }}>supabase/email-templates/</span> in the repo).
          Editing templates from this panel needs a server-side <span style={{ fontFamily: "monospace" }}>SUPABASE_MANAGEMENT_TOKEN</span> env var — ask your developer to enable it.
        </p>
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead><tr><th>Template</th><th>Subject</th><th>Type</th></tr></thead>
            <tbody>
              {TEMPLATES.map((t) => (
                <tr key={t.name}>
                  <td><b>{t.name}</b></td>
                  <td>{t.subject}</td>
                  <td>{t.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
