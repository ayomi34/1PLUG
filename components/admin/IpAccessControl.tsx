"use client";

// IP Access Control (Admin → Security & Admins).
// Real server-side enforcement lives in lib/admin.ts + middleware.ts; this
// panel manages the DB-backed whitelist through /api/admin/ip-whitelist and
// shows the audited access log from /api/admin/ip-whitelist/logs.
// Only Super Admins can change anything — everyone else gets a read-only view.

import { useCallback, useEffect, useState } from "react";
import {
  Globe, ShieldCheck, Ban, Plus, Trash2, Pencil, Check, X, RefreshCw,
  Siren, ChevronLeft, ChevronRight, Search,
} from "lucide-react";
import { api, fmtDate, LoadingBlock, EmptyRow } from "@/components/admin/shared";

const REASON_LABELS: Record<string, string> = {
  whitelisted: "Approved IP",
  ip_not_whitelisted: "IP not approved",
  ip_undetectable: "IP could not be detected",
  break_glass: "Break-glass recovery",
  not_admin: "Not an admin account",
  unauthenticated: "Not signed in",
  two_factor_required: "Two-factor required",
  edge_gate: "Blocked at edge (no session)",
  disabled: "Protection off",
};

function Switch({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} disabled={disabled}
      className={`adm-switch${checked ? " on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="adm-switch-knob" />
    </button>
  );
}

interface Entry {
  id: string;
  ipAddress: string;
  label: string;
  isActive: boolean;
  createdAt: string;
  source: "db" | "legacy";
}

export function IpAccessControl({
  isSuper,
  notify,
  fail,
}: {
  isSuper: boolean;
  notify: (m: string) => void;
  fail: (e: any) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [newIp, setNewIp] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [entrySearch, setEntrySearch] = useState("");
  const [entryPage, setEntryPage] = useState(1);
  const [editId, setEditId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [emergencyReason, setEmergencyReason] = useState("");

  const [logs, setLogs] = useState<any[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logStatus, setLogStatus] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [logPage, setLogPage] = useState(1);
  const [logsBusy, setLogsBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        page: String(entryPage),
        limit: "50",
        ...(entrySearch.trim() ? { search: entrySearch.trim() } : {}),
      });
      setData(await api(`/api/admin/ip-whitelist?${qs}`));
    } catch (e) {
      fail(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryPage, entrySearch]);

  const loadLogs = useCallback(async () => {
    setLogsBusy(true);
    try {
      const qs = new URLSearchParams({
        page: String(logPage),
        limit: "25",
        ...(logStatus ? { status: logStatus } : {}),
        ...(logSearch.trim() ? { search: logSearch.trim() } : {}),
      });
      const r = await api(`/api/admin/ip-whitelist/logs?${qs}`);
      setLogs(r.logs || []);
      setLogsTotal(r.total || 0);
    } catch (e) {
      fail(e);
    } finally {
      setLogsBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logPage, logStatus, logSearch]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadLogs(); }, [loadLogs]);

  const mutate = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try {
      const r = await fn();
      notify(r?.message || msg);
      await load();
      loadLogs();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><Globe size={15} /></span><h3>IP Access Control</h3></div>
        <LoadingBlock label="Loading IP access control…" />
      </div>
    );
  }

  const entries: Entry[] = data.entries || [];
  const counts = data.counts || { active: 0, disabled: 0, total: 0 };
  const protectionOn = !!data.protectionEnabled;
  const myIp: string | null = data.myIp || null;
  const myApproved = !!myIp && entries.some((e) => e.isActive && e.ipAddress === myIp);
  const entryPages = Math.max(1, Math.ceil((data.total || 0) / (data.limit || 50)));
  const logPages = Math.max(1, Math.ceil(logsTotal / 25));

  function toggleProtection(next: boolean) {
    if (next && !myApproved && !data.viaBreakGlass) {
      fail(new Error("Your current IP is not approved yet — approve it first (button below), then enable protection so you don't lock yourself out."));
      return;
    }
    const text = next
      ? "Turn ON IP protection? Only approved IPs will reach the admin panel and admin APIs. Your current IP is approved, so you will keep access."
      : "Turn OFF IP protection? The admin panel becomes reachable from any IP again (admin password + two-factor still apply). This is audit-logged.";
    if (!window.confirm(text)) return;
    mutate(
      () => api("/api/admin/ip-whitelist", { method: "POST", body: JSON.stringify({ action: "set-protection", enabled: next }) }),
      next ? "IP protection enabled" : "IP protection disabled"
    );
  }

  function addByIp(e: React.FormEvent) {
    e.preventDefault();
    const ipAddress = newIp.trim();
    if (!ipAddress) { fail(new Error("Enter an IP address or CIDR range")); return; }
    mutate(
      () => api("/api/admin/ip-whitelist", { method: "POST", body: JSON.stringify({ action: "add", ipAddress, label: newLabel.trim() }) }),
      "IP approved"
    ).finally(() => { setNewIp(""); setNewLabel(""); });
  }

  function addCurrent(emergency = false) {
    if (emergency) {
      if (emergencyReason.trim().length < 8) { fail(new Error("Emergency recovery needs a reason of at least 8 characters for the audit log")); return; }
      if (!window.confirm("Emergency recovery: approve your current IP from this (unapproved) network? This is break-glass access and is fully audit-logged with your reason.")) return;
    }
    mutate(
      () =>
        api("/api/admin/ip-whitelist", {
          method: "POST",
          body: JSON.stringify(
            emergency
              ? { action: "emergency-add-current", label: newLabel.trim(), reason: emergencyReason.trim() }
              : { action: "add-current", label: newLabel.trim() }
          ),
        }),
      emergency ? "Current IP approved via emergency recovery" : "Current IP approved"
    ).finally(() => setEmergencyReason(""));
  }

  function patchEntry(entry: Entry, patch: Record<string, any>, msg: string) {
    mutate(
      () => api("/api/admin/ip-whitelist", { method: "PATCH", body: JSON.stringify({ id: entry.id, ...patch }) }),
      msg
    );
  }

  function removeEntry(entry: Entry) {
    if (!window.confirm(`Remove ${entry.ipAddress} from the approved list? It will lose admin access as soon as protection processes it (immediately).`)) return;
    mutate(
      () => api(`/api/admin/ip-whitelist?id=${encodeURIComponent(entry.id)}`, { method: "DELETE" }),
      "Approved IP removed"
    );
  }

  return (
    <>
      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><Globe size={15} /></span><h3>IP Access Control</h3></div>
        <p className="pg2-note">
          Only approved IPs can reach the admin panel and sensitive admin APIs. This supplements admin
          sign-in and two-factor — it never replaces them. Public customer pages are not affected.
          {!isSuper && " Only Super Admins can change these settings."}
        </p>

        {data.viaBreakGlass && (
          <div className="adm-alert-row" style={{ marginTop: 8 }}>
            <span className="adm-alert-dot bad" />
            <span>
              <strong>You are in through audited break-glass.</strong> Your current IP is not approved —
              use emergency recovery below to approve it, or sign in again from an approved IP.
            </span>
          </div>
        )}

        <div style={{ marginTop: 10 }}>
          <div className="pg2-kvrow">
            <span>Protection status</span>
            <span className={`txp-status ${protectionOn ? "ok" : "warn"}`}><span className="dot" />{protectionOn ? "On" : "Off"}</span>
          </div>
          <div className="pg2-kvrow">
            <span>Approved IPs</span>
            <span className="pg2-val">{counts.active} active{counts.disabled ? ` · ${counts.disabled} disabled` : ""} of {counts.total}</span>
          </div>
          <div className="pg2-kvrow">
            <span>Your current IP (detected)</span>
            <span className="pg2-val mono">{myIp || "could not be detected"}</span>
          </div>
          <div className="pg2-kvrow">
            <span>Blocked attempts · 24h</span>
            <span className="pg2-val">{data.blocked24h ?? 0}</span>
          </div>
          {isSuper && (
            <div className="pg2-kvrow">
              <span>IP protection</span>
              <span className="adm-actions" style={{ margin: 0 }}>
                <Switch checked={protectionOn} disabled={busy} onChange={toggleProtection} />
              </span>
            </div>
          )}
        </div>

        {isSuper && (
          <>
            <form className="adm-actions" style={{ marginTop: 14, flexWrap: "wrap" }} onSubmit={addByIp}>
              <input
                className="input adm-grow mono" placeholder="IP or CIDR — e.g. 203.0.113.10 or 2001:db8::1"
                value={newIp} onChange={(e) => setNewIp(e.target.value)} disabled={busy} />
              <input
                className="input" placeholder="Label (optional) — e.g. Home office"
                value={newLabel} onChange={(e) => setNewLabel(e.target.value)} disabled={busy} style={{ maxWidth: 220 }} />
              <button type="submit" className="cfg-btn" disabled={busy}><Plus size={14} /> Approve IP</button>
            </form>
            <div className="adm-actions" style={{ marginTop: 8 }}>
              <button type="button" className="cfg-btn-ghost" onClick={() => addCurrent(false)} disabled={busy || !myIp}>
                <Check size={13} /> Auto-detect &amp; approve my current IP{myIp ? ` (${myIp})` : ""}
              </button>
            </div>

            {(data.viaBreakGlass || (protectionOn && myIp && !myApproved)) && (
              <div style={{ marginTop: 16, border: "1px solid #f5d6d0", background: "#fdf3f1", borderRadius: 10, padding: 12 }}>
                <div className="pg2-subhead" style={{ marginTop: 0 }}><Siren size={13} style={{ verticalAlign: -2 }} /> Emergency recovery</div>
                <p className="pg2-note">
                  Locked out by an IP change? A break-glass Super Admin (listed in the server&apos;s
                  ADMIN_IP_BREAKGLASS_EMAILS, with two-factor verified) can approve their current IP here.
                  Every use is audit-logged with your reason below. There is no public bypass link.
                </p>
                <textarea
                  className="input" rows={2} value={emergencyReason}
                  onChange={(e) => setEmergencyReason(e.target.value)}
                  placeholder="Reason for the audit log — e.g. Home ISP changed my dynamic IP this morning"
                  disabled={busy} />
                <div className="adm-actions" style={{ marginTop: 8 }}>
                  <button type="button" className="cfg-btn-ghost" onClick={() => addCurrent(true)} disabled={busy || !myIp}>
                    <Siren size={13} /> Emergency-approve my current IP
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        <div className="pg2-subhead">Approved IPs</div>
        <div className="adm-toolbar">
          <span style={{ position: "relative", flex: 1, minWidth: 180 }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#8a9a91" }} />
            <input className="input adm-grow" style={{ paddingLeft: 30 }} placeholder="Search IP or label…"
              value={entrySearch} onChange={(e) => { setEntrySearch(e.target.value); setEntryPage(1); }} />
          </span>
          <button type="button" className="cfg-btn-ghost" onClick={load} disabled={busy}><RefreshCw size={13} /> Refresh</button>
        </div>
        <div className="adm-tablewrap adm-scroll">
          <table className="pg2-table">
            <thead><tr><th>IP / CIDR</th><th>Label</th><th>Status</th><th>Date added</th>{isSuper && <th></th>}</tr></thead>
            <tbody>
              {entries.length === 0 && <EmptyRow colSpan={isSuper ? 5 : 4}>No approved IPs yet — protection cannot be enabled until at least your current IP is approved</EmptyRow>}
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="mono">
                    {e.ipAddress}
                    {e.source === "legacy" && <div className="adm-cellsub">Legacy allowlist</div>}
                    {myIp && e.isActive && e.ipAddress === myIp && <div className="adm-cellsub">This device</div>}
                  </td>
                  <td>
                    {editId === e.id ? (
                      <input className="input" value={editLabel} maxLength={80}
                        onChange={(ev) => setEditLabel(ev.target.value)} style={{ maxWidth: 200 }} />
                    ) : (
                      e.label || "—"
                    )}
                  </td>
                  <td><span className={`txp-status ${e.isActive ? "ok" : "bad"}`}><span className="dot" />{e.isActive ? "Active" : "Disabled"}</span></td>
                  <td>{e.source === "legacy" ? "—" : fmtDate(e.createdAt)}</td>
                  {isSuper && (
                    <td>
                      <div className="adm-actions">
                        {editId === e.id ? (
                          <>
                            <button className="cfg-btn-ghost" disabled={busy} onClick={() => patchEntry(e, { label: editLabel }, "Label saved")}>
                              <Check size={13} /> Save
                            </button>
                            <button className="cfg-btn-ghost" disabled={busy} onClick={() => setEditId(null)}><X size={13} /> Cancel</button>
                          </>
                        ) : (
                          <>
                            {e.source === "db" && (
                              <button className="cfg-btn-ghost" disabled={busy} onClick={() => { setEditId(e.id); setEditLabel(e.label || ""); }}>
                                <Pencil size={13} /> Edit
                              </button>
                            )}
                            <button
                              className="cfg-btn-ghost" disabled={busy}
                              onClick={() => {
                                if (e.isActive && !window.confirm(`Disable ${e.ipAddress}? Devices on it lose admin access while protection is on.`)) return;
                                patchEntry(e, { isActive: !e.isActive }, e.isActive ? "IP disabled" : "IP enabled");
                              }}
                            >
                              {e.isActive ? <><Ban size={13} /> Disable</> : <><Check size={13} /> Enable</>}
                            </button>
                            <button className="cfg-btn-ghost" disabled={busy} onClick={() => removeEntry(e)}>
                              <Trash2 size={13} /> Remove
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data.total > (data.limit || 50) && (
          <div className="adm-actions" style={{ marginTop: 8, justifyContent: "space-between" }}>
            <span className="pg2-note">{data.total} approved IPs</span>
            <span className="adm-actions">
              <button className="cfg-btn-ghost" disabled={busy || entryPage <= 1} onClick={() => setEntryPage((p) => p - 1)}><ChevronLeft size={13} /> Prev</button>
              <span className="pg2-note">Page {entryPage} of {entryPages}</span>
              <button className="cfg-btn-ghost" disabled={busy || entryPage >= entryPages} onClick={() => setEntryPage((p) => p + 1)}>Next <ChevronRight size={13} /></button>
            </span>
          </div>
        )}
      </div>

      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><ShieldCheck size={15} /></span><h3>IP Access Logs</h3></div>
        <p className="pg2-note">Every admin access attempt — allowed and blocked — with the detected IP, user and reason. Rate-limited bursts appear here and in Security alerts.</p>
        <div className="adm-toolbar">
          <input className="input adm-grow" placeholder="Search IP, route or reason…"
            value={logSearch} onChange={(e) => { setLogSearch(e.target.value); setLogPage(1); }} />
          <select className="input adm-sel" value={logStatus} onChange={(e) => { setLogStatus(e.target.value); setLogPage(1); }}>
            <option value="">All attempts</option>
            <option value="blocked">Blocked only</option>
            <option value="allowed">Allowed only</option>
          </select>
          <button type="button" className="cfg-btn-ghost" onClick={loadLogs} disabled={logsBusy}><RefreshCw size={13} /> Refresh</button>
        </div>
        <div className="adm-tablewrap adm-scroll">
          <table className="pg2-table">
            <thead><tr><th>Time</th><th>IP</th><th>User</th><th>Route</th><th>Status</th><th>Reason</th></tr></thead>
            <tbody>
              {logsBusy && logs.length === 0 && <EmptyRow colSpan={6}>Loading access logs…</EmptyRow>}
              {!logsBusy && logs.length === 0 && <EmptyRow colSpan={6}>No access attempts recorded yet</EmptyRow>}
              {logs.map((l: any) => (
                <tr key={l.id}>
                  <td>{fmtDate(l.createdAt)}</td>
                  <td className="mono">{l.ipAddress || "—"}</td>
                  <td title={l.userId || ""}>{l.userEmail || (l.userId ? `${l.userId.slice(0, 8)}…` : "— (signed out)")}</td>
                  <td className="mono" style={{ fontSize: 12 }}>{l.route}</td>
                  <td><span className={`txp-status ${l.status === "allowed" ? "ok" : "bad"}`}><span className="dot" />{l.status === "allowed" ? "Allowed" : "Blocked"}</span></td>
                  <td title={l.userAgent || ""}>{REASON_LABELS[l.reason] || l.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="adm-actions" style={{ marginTop: 8, justifyContent: "space-between" }}>
          <span className="pg2-note">{logsTotal} attempts</span>
          <span className="adm-actions">
            <button className="cfg-btn-ghost" disabled={logsBusy || logPage <= 1} onClick={() => setLogPage((p) => p - 1)}><ChevronLeft size={13} /> Prev</button>
            <span className="pg2-note">Page {logPage} of {logPages}</span>
            <button className="cfg-btn-ghost" disabled={logsBusy || logPage >= logPages} onClick={() => setLogPage((p) => p + 1)}>Next <ChevronRight size={13} /></button>
          </span>
        </div>
      </div>
    </>
  );
}
