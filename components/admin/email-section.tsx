"use client";

import { useCallback, useEffect, useState } from "react";
import { Mail, RefreshCw, Send, CircleCheck, AlertTriangle, FileText } from "lucide-react";
import { api, fmtDate, LoadingBlock, EmptyRow, type SectionProps } from "@/components/admin/shared";
import { formatNgn } from "@/lib/site";
import { Spinner } from "@/components/Loading";

function ComposerCard({ notify, fail }: { notify: SectionProps["notify"]; fail: SectionProps["fail"] }) {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState("");

  async function send() {
    const dest = to.trim();
    if (!dest.includes("@")) return fail(new Error("Enter a valid recipient email"));
    if (!subject.trim()) return fail(new Error("Enter a subject"));
    if (!message.trim()) return fail(new Error("Write a message first"));
    setBusy(true);
    setSent("");
    try {
      const r = await api("/api/admin/email", {
        method: "POST",
        body: JSON.stringify({ action: "send_custom", to: dest, subject: subject.trim(), message: message.trim() }),
      });
      const text = `Custom email sent to ${r.to} via ${r.fromName || "1PLUG"}`;
      setSent(text);
      notify("Email sent");
      setTo("");
      setSubject("");
      setMessage("");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="adm-card">
      <h2><Send size={16} style={{ verticalAlign: -2 }} /> Send custom email</h2>
      {sent && <p style={{ fontSize: 12 }}>{sent}</p>}
      <div style={{ display: "grid", gap: 10, marginTop: 8 }}>
        <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
          Recipient email
          <input className="input" type="email" placeholder="user@example.com" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
          Subject
          <input className="input" type="text" placeholder="e.g. Your 1PLUG update" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} />
        </label>
        <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
          Message — blank lines start a new paragraph, so you don't need any HTML
          <textarea className="input" rows={6} placeholder={"Hello,\n\nWrite your message here."} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        <div>
          <button type="button" className="usr-addbtn" disabled={busy || !to.trim() || !subject.trim() || !message.trim()} onClick={send}>
            {busy ? <Spinner size={14} /> : <Send size={14} />} Send email
          </button>
        </div>
      </div>
    </div>
  );
}

type LiveTpl = { key: string; name: string; subject: string; content: string };

function TemplatesEditorCard({ notify, fail }: { notify: SectionProps["notify"]; fail: SectionProps["fail"] }) {
  const [state, setState] = useState<"loading" | "off" | "err" | "on">("loading");
  const [err, setErr] = useState("");
  const [templates, setTemplates] = useState<LiveTpl[]>([]);
  const [active, setActive] = useState<string>("");
  const [draftSubject, setDraftSubject] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");

  function select(t: LiveTpl) {
    setActive(t.key);
    setDraftSubject(t.subject);
    setDraftContent(t.content);
    setSaved("");
  }

  useEffect(() => {
    let alive = true;
    api("/api/admin/email-templates")
      .then((r) => {
        if (!alive) return;
        if (!r.enabled) setState("off");
        else if (r.error) { setState("err"); setErr(r.error); }
        else {
          setState("on");
          const list: LiveTpl[] = r.templates || [];
          setTemplates(list);
          if (list[0]) select(list[0]);
        }
      })
      .catch((e) => { if (alive) { setState("err"); setErr(e?.message || "Failed to load templates"); } });
    return () => { alive = false; };
  }, []);

  const current = templates.find((t) => t.key === active);
  const dirty = !!current && (current.subject !== draftSubject || current.content !== draftContent);

  async function save() {
    setBusy(true);
    setSaved("");
    try {
      await api("/api/admin/email-templates", {
        method: "POST",
        body: JSON.stringify({ key: active, subject: draftSubject, content: draftContent }),
      });
      setTemplates((ts) => ts.map((t) => (t.key === active ? { ...t, subject: draftSubject, content: draftContent } : t)));
      const text = `${current?.name || active} template updated — live now (fully applied within ~2 min).`;
      setSaved(text);
      notify("Template saved");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="adm-card">
      <h2>Email templates — live editor</h2>
      {state === "off" && (
        <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
          The live editor is off. Add <span style={{ fontFamily: "monospace" }}>SUPABASE_MANAGEMENT_TOKEN</span> to the server
          environment (Vercel) and redeploy — then all 8 templates can be edited right here. Super Admin only.
        </p>
      )}
      {state === "loading" && <p className="muted" style={{ fontSize: 12 }}>Loading live templates…</p>}
      {state === "err" && <p style={{ fontSize: 12, color: "#b42318" }}>{err}</p>}
      {state === "on" && (
        <>
          <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>Applies to new emails within ~2 minutes.</p>
          {saved && <p style={{ fontSize: 12 }}>{saved}</p>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "10px 0" }}>
            {templates.map((t) => (
              <button key={t.key} type="button" className={t.key === active ? "btn adm-btn-sm" : "btn ghost adm-btn-sm"} onClick={() => select(t)}>
                {t.name}
              </button>
            ))}
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Subject
              <input className="input" type="text" value={draftSubject} onChange={(e) => setDraftSubject(e.target.value)} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              HTML content — supports {"{{ .ConfirmationURL }}"}, {"{{ .Token }}"}, {"{{ .SiteURL }}"}
              <textarea className="input" rows={14} value={draftContent} onChange={(e) => setDraftContent(e.target.value)} style={{ fontFamily: "monospace", fontSize: 11, lineHeight: 1.5 }} />
            </label>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" className="btn adm-btn-sm" disabled={busy || !dirty} onClick={save}>
                {busy ? <Spinner size={14} /> : <Send size={14} />} Save template
              </button>
              <button type="button" className="btn ghost adm-btn-sm" disabled={!dirty || busy} onClick={() => current && select(current)}>
                Discard changes
              </button>
              {dirty && <span className="muted" style={{ fontSize: 11 }}>Unsaved changes</span>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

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
  const smtpCls = !status?.configured ? "warn" : smtpOk ? "ok" : "bad";
  const smtpText = !status?.configured ? "Not configured" : smtpOk ? "Connected" : "Connection failed";

  const sentCount = logs.filter((l) => l.status === "sent").length;
  const emStats = [
    {
      bg: "#e9f8ef", icoBg: "#12b76a", ico: <Mail size={19} />, wm: <Mail size={58} />, wmColor: "#067647",
      value: smtpText, label: "SMTP Status", note: status?.from || status?.host || "Brevo SMTP",
    },
    {
      bg: "#e9eefc", icoBg: "#6172f3", ico: <FileText size={19} />, wm: <FileText size={58} />, wmColor: "#3538cd",
      value: String(logs.length), label: "Receipts Logged", note: "recent deposit receipts",
    },
    {
      bg: "#e3f6f0", icoBg: "#067647", ico: <CircleCheck size={19} />, wm: <CircleCheck size={58} />, wmColor: "#067647",
      value: String(sentCount), label: "Sent Successfully", note: `of ${logs.length} logged`,
    },
    {
      bg: "#fdecea", icoBg: "#f04438", ico: <AlertTriangle size={19} />, wm: <AlertTriangle size={58} />, wmColor: "#b42318",
      value: String(failedCount), label: "Failed Receipts", note: failedCount > 0 ? "resend them below" : "none failing",
    },
  ];

  return (
    <>
      <div className="tx-head">
        <div className="txp-titlebox">
          <span className="txp-titleico"><Mail size={19} /></span>
          <div>
            <h2 className="txp-title">Email</h2>
            <p className="txp-sub">Brevo SMTP delivery, test sends, custom emails and deposit-receipt logs.</p>
          </div>
        </div>
        <div className="tx-headactions">
          <button type="button" className="usr-filterbtn" onClick={load}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>

      <div className="tx-statgrid">
        {emStats.map((c) => (
          <div key={c.label} className="tx-statcard" style={{ background: c.bg }}>
            <span className="tx-statico" style={{ background: c.icoBg }}>{c.ico}</span>
            <div style={{ minWidth: 0 }}>
              <div className="tx-statval">{c.value}</div>
              <div className="tx-statlabel">{c.label}</div>
              <div className="tx-trendnote">{c.note}</div>
            </div>
            <span className="tx-statwm" style={{ color: c.wmColor }}>{c.wm}</span>
          </div>
        ))}
      </div>

      <div className="adm-card">
        <h2 className="pg-cardtitle"><Mail size={16} /> Brevo SMTP</h2>
        <dl className="adm-kv">
          <dt>Status</dt>
          <dd><span className={`txp-status ${smtpCls}`}><span className="dot" />{smtpText}</span></dd>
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
      </div>

      <ComposerCard notify={notify} fail={fail} />

      <div className="adm-panel tx-tablepanel">
        <div className="prov-listhead">
          <div className="prov-listtitle"><FileText size={18} style={{ color: "#067647" }} /> Deposit receipts</div>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
          {failedCount > 0 ? <b style={{ color: "#b42318" }}>{failedCount} of the last {logs.length} failed — resend them below.</b> : "No failures in the recent log."}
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
                  <td><span className={`txp-status ${l.status === "sent" ? "ok" : "bad"}`}><span className="dot" />{l.status === "sent" ? "Sent" : "Failed"}</span></td>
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

      <TemplatesEditorCard notify={notify} fail={fail} />
    </>
  );
}
