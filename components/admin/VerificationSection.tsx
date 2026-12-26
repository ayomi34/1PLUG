"use client";

// Admin Panel → User Management → Verification Management.
// Lists customers with their verification_status / verification_level,
// and lets admins approve, reject, suspend, reinstate, upgrade/downgrade
// levels and edit internal notes. Every action goes through
// POST /api/admin/verification (server-authoritative + audit-logged).

import { useCallback, useEffect, useState } from "react";
import {
  BadgeCheck, Clock, Crown, Star, Ban, Search, RefreshCw, ChevronLeft,
  ChevronRight, ShieldCheck, Eye, X,
} from "lucide-react";
import { api, fmtDate, LoadingBlock, EmptyRow, Pill } from "@/components/admin/shared";
import { VerificationBadge, VERIFICATION_LEVEL_LABELS, type VerificationLevel } from "@/components/VerificationBadge";

const STATUS_OPTIONS = ["", "unverified", "pending", "verified", "rejected", "suspended"];
const LEVEL_OPTIONS = ["", "none", "standard", "premium", "elite"];

function statusPill(status: string) {
  if (status === "verified") return <Pill tone="ok">Verified</Pill>;
  if (status === "pending") return <Pill tone="warn">Pending</Pill>;
  if (status === "rejected" || status === "suspended") return <Pill tone="bad">{status === "rejected" ? "Rejected" : "Suspended"}</Pill>;
  return <Pill tone="mut">Unverified</Pill>;
}

function levelCell(c: any) {
  if (c.verificationStatus !== "verified") return <span className="muted">—</span>;
  const lvl = (["standard", "premium", "elite"].includes(c.verificationLevel) ? c.verificationLevel : "standard") as VerificationLevel;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
      <VerificationBadge level={lvl} size={18} />
      <span>{VERIFICATION_LEVEL_LABELS[lvl]}</span>
    </span>
  );
}

export function VerificationSection({ notify, fail }: { notify: (m: string) => void; fail: (e: any) => void }) {
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [statusF, setStatusF] = useState("");
  const [levelF, setLevelF] = useState("");
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<any>(null);
  const [selLevel, setSelLevel] = useState("standard");
  const [selNotes, setSelNotes] = useState("");
  const [history, setHistory] = useState<any[] | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "25",
        ...(statusF ? { status: statusF } : {}),
        ...(levelF ? { level: levelF } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      });
      setData(await api(`/api/admin/verification?${qs}`));
    } catch (e) {
      fail(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, statusF, levelF, search]);

  useEffect(() => { load(); }, [load]);

  async function changeLevel(c: any, level: string) {
    setBusy(true);
    try {
      await api("/api/admin/verification", {
        method: "POST",
        body: JSON.stringify({ userId: c.id, action: "set-level", level }),
      });
      notify(level === "none" ? "Badge removed" : `Badge level upgraded — ${VERIFICATION_LEVEL_LABELS[level as VerificationLevel]}`);
      await load();
      if (selected?.id === c.id) setSelected((s2: any) => ({ ...s2, verificationLevel: level }));
    } catch (e) {
      fail(e);
      load();
    } finally {
      setBusy(false);
    }
  }

  async function openReview(c: any) {
    setSelected(c);
    setSelLevel(c.verificationLevel && c.verificationLevel !== "none" ? c.verificationLevel : "standard");
    setSelNotes(c.verificationNotes || "");
    setHistory(null);
    try {
      const r = await api(`/api/admin/verification?userId=${encodeURIComponent(c.id)}`);
      setHistory(r.history || []);
    } catch {
      setHistory([]);
    }
  }

  async function act(action: string, extra: Record<string, any> = {}, msg = "Saved") {
    if (!selected) return;
    setBusy(true);
    try {
      const r = await api("/api/admin/verification", {
        method: "POST",
        body: JSON.stringify({ userId: selected.id, action, ...extra }),
      });
      notify(msg);
      if (r.customer) {
        setSelected((s: any) => ({ ...s, ...r.customer, verificationStatus: r.customer.verificationStatus, verificationLevel: r.customer.verificationLevel, verifiedAt: r.customer.verifiedAt, verificationNotes: r.customer.verificationNotes }));
      }
      await load();
      const h = await api(`/api/admin/verification?userId=${encodeURIComponent(selected.id)}`).catch(() => null);
      if (h) setHistory(h.history || []);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <div className="adm-card cfg-card"><LoadingBlock label="Loading verification…" /></div>;

  const stats = data.stats || { totalVerified: 0, pending: 0, premium: 0, elite: 0, rejected: 0 };
  const canManage = ["super_admin", "admin"].includes(data.me?.role || "");
  const pages = Math.max(1, Math.ceil((data.total || 0) / (data.limit || 25)));

  const statCards = [
    { bg: "#e9f8ef", icoBg: "#12b76a", ico: <BadgeCheck size={19} />, wm: <BadgeCheck size={58} />, wmColor: "#067647", value: String(stats.totalVerified), label: "Verified Customers", note: "active badges" },
    { bg: "#fff3e0", icoBg: "#f79009", ico: <Clock size={19} />, wm: <Clock size={58} />, wmColor: "#b54708", value: String(stats.pending), label: "Pending Requests", note: "awaiting review" },
    { bg: "#fdf3d7", icoBg: "#d4a017", ico: <Crown size={19} />, wm: <Crown size={58} />, wmColor: "#9a7410", value: String(stats.premium), label: "Premium Verified", note: "gold badge" },
    { bg: "#eceff1", icoBg: "#111111", ico: <Star size={19} />, wm: <Star size={58} />, wmColor: "#37474f", value: String(stats.elite), label: "Elite Verified", note: "black & gold badge" },
    { bg: "#fdecea", icoBg: "#f04438", ico: <Ban size={19} />, wm: <Ban size={58} />, wmColor: "#b42318", value: String(stats.rejected), label: "Rejected", note: "applications" },
  ];

  return (
    <>
      <div className="tx-statgrid">
        {statCards.map((c) => (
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

      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><ShieldCheck size={15} /></span><h3>Verification Management</h3></div>
        <p className="pg2-note">
          Standard verification comes from KYC approval. Premium and Elite are granted here by admins only —
          customers can never assign or upgrade their own badge. Every action is audit-logged.
        </p>
        <div className="adm-toolbar">
          <span style={{ position: "relative", flex: 1, minWidth: 180 }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#8a9a91" }} />
            <input className="input adm-grow" style={{ paddingLeft: 30 }} placeholder="Search name or email…"
              value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </span>
          <select className="input adm-sel" value={statusF} onChange={(e) => { setStatusF(e.target.value); setPage(1); }} aria-label="Filter by status">
            {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s ? s[0].toUpperCase() + s.slice(1) : "All statuses"}</option>)}
          </select>
          <select className="input adm-sel" value={levelF} onChange={(e) => { setLevelF(e.target.value); setPage(1); }} aria-label="Filter by level">
            {LEVEL_OPTIONS.map((l) => <option key={l} value={l}>{l ? l[0].toUpperCase() + l.slice(1) : "All levels"}</option>)}
          </select>
          <button type="button" className="cfg-btn-ghost" onClick={load}><RefreshCw size={13} /> Refresh</button>
        </div>

        <div className="adm-tablewrap adm-scroll">
          <table className="pg2-table">
            <thead><tr><th>Customer</th><th>Status</th><th>Level</th><th>KYC</th><th>Verified on</th><th></th></tr></thead>
            <tbody>
              {(data.customers || []).length === 0 && <EmptyRow colSpan={6}>No customers match these filters</EmptyRow>}
              {(data.customers || []).map((c: any) => (
                <tr key={c.id} style={selected?.id === c.id ? { background: "#f2f8f4" } : undefined}>
                  <td>
                    {c.fullName || "—"}
                    <div className="adm-cellsub">{c.email}</div>
                  </td>
                  <td>{statusPill(c.verificationStatus)}</td>
                  <td>
                    {canManage ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                        {c.verificationStatus === "verified" && <VerificationBadge level={(["standard", "premium", "elite"].includes(c.verificationLevel) ? c.verificationLevel : "standard") as VerificationLevel} size={18} />}
                        <select
                          className="input adm-sel adm-sel-sm" aria-label="Change badge level"
                          value={c.verificationLevel || "none"} disabled={busy}
                          onChange={(e) => changeLevel(c, e.target.value)}
                        >
                          <option value="none">No badge</option>
                          <option value="standard">Standard</option>
                          <option value="premium">Premium</option>
                          <option value="elite">Elite</option>
                        </select>
                      </span>
                    ) : (
                      levelCell(c)
                    )}
                  </td>
                  <td>{c.kycStatus ? statusPill(c.kycStatus === "pending" ? "pending" : c.kycStatus) : <span className="muted">Not submitted</span>}</td>
                  <td>{c.verifiedAt ? fmtDate(c.verifiedAt) : "—"}</td>
                  <td>
                    <button type="button" className="cfg-btn-ghost" onClick={() => openReview(c)}>
                      <Eye size={13} /> Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="adm-actions" style={{ marginTop: 8, justifyContent: "space-between" }}>
          <span className="pg2-note">{data.total} customers</span>
          <span className="adm-actions">
            <button className="cfg-btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={13} /> Prev</button>
            <span className="pg2-note">Page {page} of {pages}</span>
            <button className="cfg-btn-ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next <ChevronRight size={13} /></button>
          </span>
        </div>
      </div>

      {selected && (
        <div className="pg2-card" style={{ borderColor: "#bfe3cf" }}>
          <div className="pg2-chead">
            <span className="pg2-ico"><ShieldCheck size={15} /></span>
            <h3>Review — {selected.fullName || selected.email}</h3>
            <button type="button" className="cfg-btn-ghost" style={{ marginLeft: "auto" }} onClick={() => setSelected(null)}><X size={13} /> Close</button>
          </div>
          <div className="pg2-kvrow"><span>Current status</span><span>{statusPill(selected.verificationStatus)}</span></div>
          <div className="pg2-kvrow"><span>Current level</span><span className="pg2-val">{levelCell(selected)}</span></div>
          <div className="pg2-kvrow"><span>Email</span><span className="pg2-val">{selected.email}</span></div>
          <div className="pg2-kvrow"><span>Verified on</span><span className="pg2-val">{selected.verifiedAt ? fmtDate(selected.verifiedAt) : "—"}</span></div>

          <div className="adm-field" style={{ marginTop: 12 }}>
            <label>Verification level (applies on approve / save level)</label>
            <select className="input adm-sel" value={selLevel} onChange={(e) => setSelLevel(e.target.value)} disabled={busy}>
              <option value="standard">Standard</option>
              <option value="premium">Premium</option>
              <option value="elite">Elite</option>
              <option value="none">None (no badge)</option>
            </select>
          </div>
          <div className="adm-field">
            <label>Internal notes (admins only — never shown to the customer)</label>
            <textarea className="input" rows={2} maxLength={500} value={selNotes}
              onChange={(e) => setSelNotes(e.target.value)} disabled={busy}
              placeholder="e.g. Premium granted — long-standing high-volume customer" />
          </div>

          <div className="adm-actions" style={{ flexWrap: "wrap", marginTop: 4 }}>
            <button type="button" className="cfg-btn" disabled={busy}
              onClick={() => act("approve", { level: selLevel === "none" ? "standard" : selLevel, notes: selNotes }, selected.verificationStatus === "verified" ? "Verification updated" : "Customer approved")}>
              <BadgeCheck size={14} /> {selected.verificationStatus === "verified" ? "Approve / update level" : "Approve verification"}
            </button>
            <button type="button" className="cfg-btn-ghost" disabled={busy}
              onClick={() => act("set-level", { level: selLevel, notes: selNotes }, "Level saved")}>
              Save level only
            </button>
            <button type="button" className="cfg-btn-ghost" disabled={busy}
              onClick={() => act("set-notes", { notes: selNotes }, "Notes saved")}>
              Save notes
            </button>
            {selected.verificationStatus === "suspended" ? (
              <button type="button" className="cfg-btn-ghost" disabled={busy}
                onClick={() => act("reinstate", { notes: selNotes }, "Verification reinstated")}>
                Reinstate
              </button>
            ) : (
              <button type="button" className="cfg-btn-ghost" disabled={busy}
                onClick={() => {
                  if (!window.confirm(`Suspend verification for ${selected.email}? Their badge stops displaying immediately.`)) return;
                  act("suspend", { notes: selNotes }, "Verification suspended");
                }}>
                <Ban size={13} /> Suspend
              </button>
            )}
            <button type="button" className="cfg-btn-ghost" disabled={busy}
              onClick={() => {
                if (!window.confirm(`Reject verification for ${selected.email}? Their badge stops displaying.`)) return;
                act("reject", { notes: selNotes }, "Verification rejected");
              }}>
                Reject
            </button>
          </div>

          <div className="pg2-subhead">Verification history</div>
          {history === null ? (
            <p className="pg2-note">Loading history…</p>
          ) : history.length === 0 ? (
            <p className="pg2-note">No recorded verification actions yet (KYC approvals before this system are in the KYC review).</p>
          ) : (
            <div className="adm-tablewrap adm-scroll">
              <table className="pg2-table">
                <thead><tr><th>Time</th><th>Admin</th><th>Action</th><th>Change</th></tr></thead>
                <tbody>
                  {history.map((h: any, i: number) => (
                    <tr key={i}>
                      <td>{fmtDate(h.created_at)}</td>
                      <td>{h.actor_email}<div className="adm-cellsub">{h.actor_role}</div></td>
                      <td className="mono">{h.action}</td>
                      <td>
                        {h.details?.from || h.details?.to
                          ? `${h.details?.from?.status || "—"}/${h.details?.from?.level || "—"} → ${h.details?.to?.status || h.details?.decision || "—"}${h.details?.to?.level ? "/" + h.details.to.level : ""}`
                          : h.details?.decision || "—"}
                        {h.details?.notes ? <div className="adm-cellsub">“{h.details.notes}”</div> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
