"use client";

// Functional admin sections: Transactions, VTU Services, Payment Gateways,
// Website CMS, Security & Admins (RBAC/2FA/sessions/logs), System Settings.
// Every control here hits a real API and persists to app_settings/audit —
// no mockups. SectionProps come from components/admin/shared.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  X, Download, Search, RefreshCw, Eye, RotateCcw, ShieldCheck, KeyRound,
  Smartphone, LogOut, Plus, Trash2, ChevronLeft, ChevronRight, Globe, Ban,
  MoreHorizontal, Check, ArrowLeftRight, CalendarRange, ChevronDown, Wallet,
  ChartColumn, Zap, Clock, TrendingUp, TrendingDown, CircleCheck, Pause,
  ShoppingCart, Settings2, Pencil, EllipsisVertical, LayoutGrid, Layers, ListFilter,
  CreditCard, Server, Tag, Megaphone, SlidersHorizontal, FileText, AlertTriangle, Gauge, Play, Signal, Tv, GraduationCap, IdCard, Bell, ImagePlus, Upload, ArrowUp, ArrowDown,
} from "lucide-react";
import { api, authHeaders, fmtDate, Pill, statusPill, LoadingBlock, EmptyRow, type SectionProps } from "@/components/admin/shared";
import { supabaseBrowser } from "@/lib/supabase";
import { IpAccessControl } from "@/components/admin/IpAccessControl";
import { formatNgn, HOME_BANNER_LINK_OPTIONS } from "@/lib/site";

/* -------------------------------------------------------------- helpers */

export function Toggle({ checked, disabled, small, onChange }: { checked: boolean; disabled?: boolean; small?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} disabled={disabled}
      className={`adm-switch${small ? " adm-switch-sm" : ""}${checked ? " on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="adm-switch-knob" />
    </button>
  );
}

function ConfirmModal({ title, text, confirmLabel = "Confirm", danger, busy, onCancel, onConfirm }: {
  title: string; text: string; confirmLabel?: string; danger?: boolean; busy?: boolean;
  onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <div className="adm-modal-wrap" onClick={onCancel}>
      <div className="adm-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <p>{text}</p>
        <div className="adm-actions">
          <button className="btn ghost adm-btn-sm" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className={`btn adm-btn-sm${danger ? " adm-btn-danger" : ""}`} onClick={onConfirm} disabled={busy}>
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

async function saveSettings(key: string, value: any) {
  return api("/api/admin/settings", { method: "POST", body: JSON.stringify({ key, value }) });
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function downloadAuthed(path: string, name: string) {
  const headers = await authHeaders();
  const res = await fetch(path, { headers });
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  downloadBlob(await res.blob(), name);
}

const clone = (v: any) => JSON.parse(JSON.stringify(v));

/* ---------------------------------------------------------- Transactions */

const SERVICE_LABELS: Record<string, string> = {
  airtime: "Airtime", data: "Data", cable: "Cable TV", electricity: "Electricity",
  exam: "Exam PIN", "nin-slip": "ID slip", funding: "Funding",
};

export function TransactionsSection({ notify, fail }: SectionProps) {
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [gateway, setGateway] = useState("");
  const [rangeDays, setRangeDays] = useState(7);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [stats, setStats] = useState<any>(null);
  const [deltas, setDeltas] = useState<any>(null);
  const [q, setQ] = useState("");
  const [qApplied, setQApplied] = useState("");
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<any>(null);
  const [confirm, setConfirm] = useState<{ action: string; tx: any } | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [rechecking, setRechecking] = useState(false);

  const rangeLabel = rangeDays === 0 ? "All Time" : rangeDays === 1 ? "Today" : rangeDays === 7 ? "Last 7 Days" : "Last 30 Days";
  const rangeOptions = [
    { d: 0, label: "All Time" },
    { d: 1, label: "Today" },
    { d: 7, label: "Last 7 Days" },
    { d: 30, label: "Last 30 Days" },
  ];

  const buildParams = useCallback((forExport = false) => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (category) params.set("category", category);
    if (gateway) params.set("gateway", gateway);
    if (qApplied) params.set("q", qApplied);
    if (rangeDays > 0) params.set("days", String(rangeDays));
    if (!forExport) {
      params.set("page", String(page));
      params.set("perPage", String(perPage));
    }
    return params;
  }, [status, category, gateway, qApplied, rangeDays, page, perPage]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api(`/api/admin/transactions?${buildParams()}`);
      setRows(d.transactions || []);
      setTotal(d.total || 0);
      setPerPage(d.perPage || 10);
      setStats(d.stats || null);
      setDeltas(d.deltas || null);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildParams]);

  useEffect(() => { load(); }, [load]);

  const pages = Math.max(1, Math.ceil(total / perPage));
  const showFrom = total === 0 ? 0 : (page - 1) * perPage + 1;
  const showTo = Math.min(total, page * perPage);
  const pageWindow = (): (number | "…")[] => {
    if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
    const nums = [1, page - 1, page, page + 1, pages]
      .filter((n, i, a) => n >= 1 && n <= pages && a.indexOf(n) === i)
      .sort((a, b) => a - b);
    const out: (number | "…")[] = [];
    nums.forEach((n, i) => {
      if (i > 0 && n - nums[i - 1] > 1) out.push("…");
      out.push(n);
    });
    return out;
  };

  async function openDetail(reference: string) {
    try {
      setDetail(await api(`/api/admin/transactions/${encodeURIComponent(reference)}`));
    } catch (e) {
      fail(e);
    }
  }

  async function runAction() {
    if (!confirm) return;
    const { action, tx } = confirm;
    setBusy(true);
    try {
      const r = await api(`/api/admin/transactions/${encodeURIComponent(tx.reference)}`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      notify(r.message || "Done");
      if (r.mismatch) setTimeout(() => fail(new Error(r.mismatch)), 50);
      setConfirm(null);
      load();
      if (detail) openDetail(tx.reference);
    } catch (e) {
      setConfirm(null);
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function verify(tx: any) {
    try {
      const r = await api(`/api/admin/transactions/${encodeURIComponent(tx.reference)}`, {
        method: "POST",
        body: JSON.stringify({ action: "verify" }),
      });
      notify(r.message || "Status checked");
      if (r.mismatch) setTimeout(() => fail(new Error(r.mismatch)), 50);
      load();
      if (detail) openDetail(tx.reference);
    } catch (e) {
      fail(e);
    }
  }

  async function recheckAll() {
    setRechecking(true);
    try {
      const d = await api("/api/admin/transactions", { method: "POST", body: JSON.stringify({ action: "recheck_all" }) });
      notify(d.message || "Pending transactions rechecked");
      load();
    } catch (e) {
      fail(e);
    } finally {
      setRechecking(false);
    }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      await downloadAuthed(`/api/admin/transactions/export?${buildParams(true)}`, "1plug-transactions.csv");
      notify("Export downloaded");
    } catch (e) {
      fail(e);
    } finally {
      setExporting(false);
    }
  }

  const canRetry = (tx: any) => tx.kind === "purchase" && tx.status === "failed";
  const canRefund = (tx: any) => tx.kind === "purchase" && (tx.status === "pending" || tx.status === "completed");

  const fmtDateTimeSec = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const p = (n: number) => String(n).padStart(2, "0");
    return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };

  const prettyService = (tx: any) => {
    let base = "";
    if (tx.kind === "deposit") base = "Wallet Funding";
    else if (tx.kind === "purchase") base = SERVICE_LABELS[tx.category] || tx.category || "Purchase";
    else if (tx.kind === "refund") base = "Refund";
    else if (tx.kind === "payme_out" || tx.kind === "payme_in") base = "Transfer";
    else base = SERVICE_LABELS[tx.category] || tx.category || tx.kind || "—";
    const hay = `${tx.service_id || ""} ${tx.description || ""}`.toLowerCase();
    const keys = ["mtn", "airtel", "9mobile", "glo", "dstv", "gotv", "startimes", "ikedc", "ekedc", "ibedc", "kaedco", "kedco", "eedc", "jedc", "phed", "aedc", "bedc", "aba", "waec", "neco", "jamb", "nabteb"];
    const found = keys.find((k) => hay.includes(k));
    const pretty: Record<string, string> = {
      mtn: "MTN", airtel: "Airtel", glo: "Glo", "9mobile": "9mobile",
      dstv: "DSTV", gotv: "GOtv", startimes: "StarTimes",
      waec: "WAEC", neco: "NECO", jamb: "JAMB", nabteb: "NABTEB",
    };
    const det = found ? pretty[found] || found.toUpperCase() : "";
    return det && det !== base ? `${base} (${det})` : base;
  };

  const gatewayLabel = (tx: any) => {
    const desc = String(tx.description || "");
    if (tx.kind === "deposit") return /palmpay/i.test(desc) ? "PalmPay" : "Paystack";
    if (tx.kind === "purchase") {
      if (tx.category === "airtime" || tx.category === "data") return "SMEPlug";
      if (["cable", "electricity", "exam", "nin-slip"].includes(tx.category)) return "MZ Telecoms";
      return "OnePlug";
    }
    return "OnePlug Wallet";
  };

  const statusDot = (s: string) => {
    if (s === "completed") return <span className="txp-status ok"><span className="dot" />Successful</span>;
    if (s === "failed") return <span className="txp-status bad"><span className="dot" />Failed</span>;
    if (s === "pending") return <span className="txp-status warn"><span className="dot" />Pending</span>;
    return <span className="txp-status mut"><span className="dot" />{s}</span>;
  };

  const trend = (pct: number | null | undefined, invert = false) => {
    if (pct == null) return <span className="tx-trendnote">vs previous period</span>;
    const good = invert ? pct < 0 : pct > 0;
    const bad = invert ? pct > 0 : pct < 0;
    const cls = good ? " up" : bad ? " down" : "";
    return (
      <span className={"tx-trend" + cls}>
        {pct > 0 ? <TrendingUp size={12} /> : pct < 0 ? <TrendingDown size={12} /> : null}
        {pct > 0 ? "+" : ""}{pct}%
      </span>
    );
  };

  const detailTx = detail?.transaction;
  const kv = (k: string, v: React.ReactNode) => (
    <div className="adm-kvrow" key={k}><span>{k}</span><b>{v}</b></div>
  );

  const statCards = [
    {
      bg: "#e9f8ef", icoBg: "#12b76a", ico: "₦", wm: <Wallet size={58} />, wmColor: "#067647",
      value: stats ? formatNgn(Number(stats.totalAmountNgn || 0)) : "—",
      label: "Total Amount", trendNode: trend(deltas?.amountPct),
    },
    {
      bg: "#e9eefc", icoBg: "#6172f3", ico: <ArrowLeftRight size={19} />, wm: <ChartColumn size={58} />, wmColor: "#3538cd",
      value: stats ? Number(stats.txCount || 0).toLocaleString() : "—",
      label: "Total Transactions", trendNode: trend(deltas?.txPct),
    },
    {
      bg: "#fff3e0", icoBg: "#f79009", ico: <CircleCheck size={19} />, wm: <ShieldCheck size={58} />, wmColor: "#b54708",
      value: stats?.successRate == null ? "—" : stats.successRate + "%",
      label: "Success Rate", trendNode: trend(deltas?.successPct),
    },
    {
      bg: "#e3f6f0", icoBg: "#067647", ico: <Clock size={19} />, wm: <Zap size={58} />, wmColor: "#067647",
      value: stats ? Number(stats.pendingCount || 0).toLocaleString() : "—",
      label: "Pending", trendNode: trend(deltas?.pendingPct, true),
    },
  ];

  return (
    <div>
      <div className="tx-head">
        <div className="txp-titlebox">
          <span className="txp-titleico"><ArrowLeftRight size={19} /></span>
          <div>
            <h2 className="txp-title">Transactions</h2>
            <p className="txp-sub">Monitor and manage all transactions on your platform.</p>
          </div>
        </div>
        <div className="tx-headactions">
          <button type="button" className="btn ghost adm-btn-sm" onClick={recheckAll} disabled={rechecking}>
            <RefreshCw size={14} /> {rechecking ? "Checking…" : "Recheck pending"}
          </button>
          <button type="button" className="tx-exportbtn" onClick={exportCsv} disabled={exporting}>
            <Download size={15} /> {exporting ? "Exporting…" : "Export Report"}
          </button>
          <div className="adm-rangewrap">
            <button type="button" className="adm-rangebtn" onClick={() => setRangeOpen((o) => !o)} aria-haspopup="menu" aria-expanded={rangeOpen}>
              <CalendarRange size={15} /> {rangeLabel} <ChevronDown size={14} />
            </button>
            {rangeOpen && (
              <div className="adm-rangemenu" role="menu">
                {rangeOptions.map((o) => (
                  <button key={o.d} type="button" role="menuitem" className={rangeDays === o.d ? "sel" : ""} onClick={() => { setRangeDays(o.d); setPage(1); setRangeOpen(false); }}>
                    {o.label} {rangeDays === o.d ? <Check size={14} /> : null}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="tx-statgrid">
        {statCards.map((c) => (
          <div key={c.label} className="tx-statcard" style={{ background: c.bg }}>
            <span className="tx-statico" style={{ background: c.icoBg }}>{c.ico}</span>
            <div style={{ minWidth: 0 }}>
              <div className="tx-statval">{c.value}</div>
              <div className="tx-statlabel">{c.label}</div>
              {c.trendNode}
            </div>
            <span className="tx-statwm" style={{ color: c.wmColor }}>{c.wm}</span>
          </div>
        ))}
      </div>

      <div className="tx-filters">
        <div className="tx-selwrap">
          <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} aria-label="Filter by service">
            <option value="">All Services</option>
            {Object.entries(SERVICE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <ChevronDown size={15} />
        </div>
        <div className="tx-selwrap">
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter by status">
            <option value="">All Status</option>
            <option value="completed">Successful</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
          </select>
          <ChevronDown size={15} />
        </div>
        <div className="tx-selwrap">
          <select value={gateway} onChange={(e) => { setGateway(e.target.value); setPage(1); }} aria-label="Filter by gateway">
            <option value="">All Payment Gateways</option>
            <option value="paystack">Paystack</option>
            <option value="smeplug">SMEPlug</option>
            <option value="mz">MZ Telecoms</option>
            <option value="wallet">Internal Wallet</option>
          </select>
          <ChevronDown size={15} />
        </div>
        <div className="tx-selwrap">
          <select value={String(rangeDays)} onChange={(e) => { setRangeDays(Number(e.target.value)); setPage(1); }} aria-label="Filter by date range">
            {rangeOptions.map((o) => <option key={o.d} value={String(o.d)}>{o.label === "All Time" ? "All Time" : o.label}</option>)}
          </select>
          <ChevronDown size={15} />
        </div>
        <form
          className="tx-searchbox"
          onSubmit={(e) => { e.preventDefault(); setQApplied(q.trim()); setPage(1); }}
        >
          <Search size={15} />
          <input placeholder="Search by reference, user…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search transactions" />
          <button type="submit" className="btn ghost adm-btn-sm"><Search size={14} /> Search</button>
        </form>
      </div>

      <div className="adm-panel tx-tablepanel">
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr><th>#</th><th>Date &amp; Time</th><th>Reference</th><th>User</th><th>Service</th><th>Amount</th><th>Status</th><th>Gateway</th><th>Action</th></tr>
            </thead>
            <tbody>
              {loading && <EmptyRow colSpan={9}>Loading…</EmptyRow>}
              {!loading && rows.length === 0 && <EmptyRow colSpan={9}>No transactions found</EmptyRow>}
              {!loading && rows.map((tx, i) => (
                <tr key={tx.reference}>
                  <td>{(page - 1) * perPage + i + 1}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtDateTimeSec(tx.created_at)}</td>
                  <td><span className="mono">{tx.reference}</span></td>
                  <td title={tx.email || ""} style={{ maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis" }}>{tx.email || "—"}</td>
                  <td title={tx.service_id || ""}>{prettyService(tx)}</td>
                  <td>{formatNgn(Math.abs(Number(tx.amount || 0)))}</td>
                  <td>{statusDot(tx.status)}</td>
                  <td>{gatewayLabel(tx)}</td>
                  <td><button type="button" className="tx-viewbtn" onClick={() => openDetail(tx.reference)}>View</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="tx-pager">
        <span>Showing {showFrom} – {showTo} of {total.toLocaleString()} transactions</span>
        <div className="tx-pagebtns">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
          {pageWindow().map((p, i) =>
            p === "…" ? (
              <span key={"dots" + i} className="tx-pagedots">…</span>
            ) : (
              <button key={p} type="button" className={"tx-pagenum" + (p === page ? " active" : "")} onClick={() => setPage(p)}>{p}</button>
            )
          )}
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
          <span className="tx-selwrap tx-perpage">
            <select value={String(perPage)} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }} aria-label="Transactions per page">
              {[10, 25, 50].map((n) => <option key={n} value={String(n)}>{n}</option>)}
            </select>
            <ChevronDown size={14} />
          </span>
        </div>
      </div>

      {detailTx && (
        <div className="adm-drawer-wrap" onClick={() => setDetail(null)}>
          <aside className="adm-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="adm-drawer-head">
              <div>
                <div className="mono" style={{ fontWeight: 500, fontSize: 13 }}>{detailTx.reference}</div>
                <div className="adm-cellsub">{fmtDate(detailTx.created_at)}</div>
              </div>
              <button className="adm-icon-btn" onClick={() => setDetail(null)} aria-label="Close"><X size={17} /></button>
            </div>
            {kv("Status", statusPill(detailTx.status))}
            {kv("Amount", formatNgn(Number(detailTx.amount)))}
            {kv("Type", `${detailTx.kind}${detailTx.category ? ` · ${SERVICE_LABELS[detailTx.category] || detailTx.category}` : ""}`)}
            {kv("Customer", detailTx.email || detailTx.user_id)}
            {detailTx.balance !== null && detailTx.balance !== undefined && kv("Wallet balance", formatNgn(Number(detailTx.balance)))}
            {detailTx.recipient && kv("Recipient", detailTx.recipient)}
            {detailTx.service_id && kv("Service ID", detailTx.service_id)}
            {detailTx.variation_code && kv("Variation", detailTx.variation_code)}
            {detailTx.provider_status && kv("Provider status", detailTx.provider_status)}
            {detailTx.token && kv("Token / PIN", detailTx.token)}
            {detailTx.description && kv("Description", detailTx.description)}
            <h4 className="adm-drawer-h">Provider response</h4>
            <pre className="adm-pre">{detailTx.provider_response ? JSON.stringify(detailTx.provider_response, null, 2) : "—"}</pre>
            {(detail.related?.retries?.length > 0 || detail.related?.refund) && (
              <>
                <h4 className="adm-drawer-h">Related</h4>
                {detail.related.refund && (
                  <div className="adm-kvrow"><span>Admin refund</span><b className="mono">{detail.related.refund.reference}</b></div>
                )}
                {(detail.related.retries || []).map((r: any) => (
                  <div className="adm-kvrow" key={r.reference}>
                    <span className="mono">{r.reference}</span><b>{statusPill(r.status)}</b>
                  </div>
                ))}
              </>
            )}
            <div className="adm-actions" style={{ marginTop: 16 }}>
              {detailTx.kind === "purchase" && (
                <button className="btn ghost adm-btn-sm" onClick={() => verify(detailTx)}><RefreshCw size={14} /> Verify status</button>
              )}
              {canRetry(detailTx) && (
                <button className="btn adm-btn-sm" onClick={() => setConfirm({ action: "retry", tx: detailTx })}><RotateCcw size={14} /> Retry</button>
              )}
              {canRefund(detailTx) && (
                <button className="btn ghost adm-btn-sm" onClick={() => setConfirm({ action: "refund", tx: detailTx })}><Ban size={14} /> Refund</button>
              )}
            </div>
          </aside>
        </div>
      )}

      {confirm && (
        <ConfirmModal
          title={confirm.action === "retry" ? "Retry this transaction?" : "Refund this transaction?"}
          text={
            confirm.action === "retry"
              ? `The wallet will be charged ${formatNgn(Number(confirm.tx.amount))} again and this service will be delivered now.`
              : confirm.tx.status === "completed"
                ? `${formatNgn(Number(confirm.tx.amount))} will be credited to the customer's wallet. The purchase record stays completed for audit.`
                : `${formatNgn(Number(confirm.tx.amount))} returns to the customer's wallet.`
          }
          confirmLabel={confirm.action === "retry" ? "Retry & charge" : "Refund"}
          danger={confirm.action === "refund"}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={runAction}
        />
      )}
    </div>
  );
}

/* --------------------------------------------------------------- Services */

const NETWORKS_LIST: [string, string][] = [["mtn", "MTN"], ["airtel", "Airtel"], ["glo", "Glo"], ["9mobile", "9mobile"]];
const CABLE_LIST: [string, string][] = [["dstv", "DStv"], ["gotv", "GOtv"], ["startimes", "StarTimes"]];
const DISCO_LIST: [string, string][] = [
  ["ibedc", "IBEDC"], ["ikedc", "IKEDC"], ["ekedc", "EKEDC"], ["aedc", "AEDC"], ["bedc", "BEDC"],
  ["phed", "PHED"], ["kaedco", "KAEDCO"], ["kedco", "KEDCO"], ["eedc", "EEDC"], ["jedc", "JED"], ["aba", "ABA"],
];
const EXAM_LIST: [string, string][] = [["waec", "WAEC"], ["neco", "NECO"], ["jamb", "JAMB"], ["nabteb", "NABTEB"]];

export function ServicesSection({ notify, fail }: SectionProps) {
  const [svc, setSvc] = useState<any>(null);
  const [suppliers, setSuppliers] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<{ text: string; apply: () => void } | null>(null);
  const [overview, setOverview] = useState<any>(null);
  const [statusF, setStatusF] = useState("");
  const [catF, setCatF] = useState("");
  const [provF, setProvF] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [menuId, setMenuId] = useState<string | null>(null);
  const configRef = useRef<HTMLDivElement>(null);

  async function loadOverview() {
    try {
      setOverview(await api("/api/admin/services-overview"));
    } catch { /* table shows placeholders */ }
  }

  useEffect(() => {
    api("/api/admin/settings")
      .then((d) => setSvc(d.vtu_services))
      .catch(fail);
    api("/api/admin/suppliers")
      .then((d) => setSuppliers(d.suppliers))
      .catch(() => {});
    loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function testSupplier(id: string) {
    setBusy(true);
    try {
      const r = await api("/api/admin/suppliers", { method: "POST", body: JSON.stringify({ action: "test", supplier: id }) });
      notify(r.message || "Connected");
      const d = await api("/api/admin/suppliers");
      setSuppliers(d.suppliers);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  function supplierLine(s: any) {
    if (!s) return null;
    if (!s.configured) return "Not configured";
    const bal = s.balance !== null && s.balance !== undefined ? formatNgn(Number(s.balance)) : "balance unreadable";
    return `${bal}${s.lowBalance ? " · low float" : ""}`;
  }

  async function persist(next: any) {
    setBusy(true);
    try {
      const r = await saveSettings("vtu_services", next);
      setSvc(r.value);
      notify("Saved — live now");
      loadOverview();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  function major(label: string, mutate: (draft: any) => void) {
    if (!svc) return;
    const next = clone(svc);
    mutate(next);
    setConfirm({ text: `${label} — applies to customers immediately.`, apply: () => persist(next) });
  }

  function sub(mutate: (draft: any) => void) {
    if (!svc) return;
    const next = clone(svc);
    mutate(next);
    persist(next);
  }

  function scrollToConfig() {
    setMenuId(null);
    configRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function setRowEnabled(row: any, on: boolean) {
    setMenuId(null);
    const t = row.toggle;
    if (t.kind === "major") {
      major(on ? "Enable ID slips" : "Disable ID slips", (d) => { d.id_slip.enabled = on; });
      return;
    }
    if (!on) {
      sub((d) => { d[t.section][t.group][t.key] = false; });
      return;
    }
    // Turning ON: clear the first blocker in master → provider → section → chip.
    if (svc.enabled === false) { major("All VTU purchases", (d) => { d.enabled = true; }); return; }
    const provKey = row.provider === "SMEPlug" ? "smeplug" : "mz";
    if (svc.providers?.[provKey] === false) { major(row.provider, (d) => { d.providers[provKey] = true; }); return; }
    if (svc[t.section]?.enabled === false) { major(row.categoryLabel, (d) => { d[t.section].enabled = true; }); return; }
    if (svc[t.section]?.[t.group]?.[t.key] === false) {
      sub((d) => { d[t.section][t.group][t.key] = true; });
    }
  }

  if (!svc) return <div className="adm-card"><LoadingBlock label="Loading services…" /></div>;

  const svcPill = (on: boolean) => (
    <span className={`svcfg-pill${on ? " on" : ""}`}>
      {on && <Check size={11} strokeWidth={3.5} />}
      {on ? "Active" : "Inactive"}
    </span>
  );

  const sgroup = (p: {
    icon: any; bg: string; fg: string; label: string; on: boolean;
    onChange: (v: boolean) => void;
    list?: [string, string][];
    get?: (d: any) => Record<string, boolean>;
    set?: (d: any, k: string, v: boolean) => void;
  }) => {
    const subText = p.list && p.get ? p.list.filter(([k]) => p.get!(svc)[k] !== false).map(([, l]) => l).join(" \u00b7 ") : "";
    return (
      <div className="svcfg-group" key={p.label}>
        <div className="svcfg-row">
          <span className="svcfg-ico" style={{ background: p.bg, color: p.fg }}>{p.icon}</span>
          <div className="svcfg-main">
            <b>{p.label}</b>
            {subText && <span className="svcfg-sub">{subText}</span>}
          </div>
          {svcPill(p.on)}
          <Toggle checked={p.on} disabled={busy} onChange={p.onChange} />
        </div>
        {p.list && p.get && p.set && (
          <div className="svcfg-chips">
            {p.list.map(([k, label]) => {
              const on = p.get!(svc)[k] !== false;
              return (
                <button
                  key={k} type="button" disabled={!p.on || busy}
                  className={`svcfg-chip${on ? " on" : ""}`}
                  onClick={() => sub((d) => p.set!(d, k, !on))}
                >
                  {on && <Check size={12} strokeWidth={3} />} {label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const timeAgo = (iso: string | null) => {
    if (!iso) return "Never";
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins} min${mins === 1 ? "" : "s"} ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
    const days = Math.floor(hrs / 24);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  };

  const initialsOf = (name: string) =>
    name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();


  const allRows: any[] = overview?.rows || [];
  const categories = [...new Set(allRows.map((r) => r.categoryLabel))];
  const filtered = allRows.filter((r) => {
    if (statusF === "active" && !r.enabled) return false;
    if (statusF === "disabled" && r.enabled) return false;
    if (catF && r.categoryLabel !== catF) return false;
    if (provF && r.provider !== provF) return false;
    if (q && !r.name.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });
  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, pages);
  const pageRows = filtered.slice((safePage - 1) * perPage, safePage * perPage);
  const showFrom = filtered.length === 0 ? 0 : (safePage - 1) * perPage + 1;
  const showTo = Math.min(filtered.length, safePage * perPage);
  const pageWindow = (): (number | "…")[] => {
    if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
    const nums = [1, safePage - 1, safePage, safePage + 1, pages]
      .filter((n, i, a) => n >= 1 && n <= pages && a.indexOf(n) === i)
      .sort((a, b) => a - b);
    const out: (number | "…")[] = [];
    nums.forEach((n, i) => {
      if (i > 0 && n - nums[i - 1] > 1) out.push("…");
      out.push(n);
    });
    return out;
  };


  return (
    <>
      <div className="cfg-head">
        <div className="cfg-titlebox">
          <span className="cfg-titleico"><Zap size={17} /></span>
          <h2 className="cfg-title">VTU Services</h2>
        </div>
        <div className="cfg-actions">
          <button type="button" className="cfg-btn-ghost" onClick={scrollToConfig}>
            <Settings2 size={14} /> Service configuration
          </button>
        </div>
      </div>

            <div className="tx-statgrid">
        {[
          {
            bg: "#e9f8ef", icoBg: "#12b76a", ico: <ChartColumn size={19} />, wm: <LayoutGrid size={58} />, wmColor: "#067647",
            value: overview ? Number(overview.stats.totalServices).toLocaleString() : "—",
            label: "Total Services", trendNode: <span className="tx-trendnote">vs previous period</span>,
          },
          {
            bg: "#e9eefc", icoBg: "#6172f3", ico: <CircleCheck size={19} />, wm: <Layers size={58} />, wmColor: "#3538cd",
            value: overview ? Number(overview.stats.activeServices).toLocaleString() : "—",
            label: "Active Services", trendNode: <span className="tx-trendnote">vs previous period</span>,
          },
          {
            bg: "#fff3e0", icoBg: "#f79009", ico: <Pause size={19} />, wm: <Pause size={58} />, wmColor: "#b54708",
            value: overview ? Number(overview.stats.disabledServices).toLocaleString() : "—",
            label: "Disabled Services", trendNode: <span className="tx-trendnote">vs previous period</span>,
          },
          {
            bg: "#e3f6f0", icoBg: "#067647", ico: <ShoppingCart size={19} />, wm: <ShoppingCart size={58} />, wmColor: "#067647",
            value: overview ? Number(overview.stats.purchases30d).toLocaleString() : "—",
            label: "Purchases (30d)",
            trendNode: (() => {
              const pct = overview?.deltas?.purchasesPct;
              if (pct == null) return <span className="tx-trendnote">vs previous period</span>;
              const cls = pct > 0 ? " up" : pct < 0 ? " down" : "";
              return (
                <span className={"tx-trend" + cls}>
                  {pct > 0 ? <TrendingUp size={12} /> : pct < 0 ? <TrendingDown size={12} /> : null}
                  {pct > 0 ? "+" : ""}{pct}%
                </span>
              );
            })(),
          },
        ].map((c) => (
          <div key={c.label} className="tx-statcard" style={{ background: c.bg }}>
            <span className="tx-statico" style={{ background: c.icoBg }}>{c.ico}</span>
            <div style={{ minWidth: 0 }}>
              <div className="tx-statval">{c.value}</div>
              <div className="tx-statlabel">{c.label}</div>
              {c.trendNode}
            </div>
            <span className="tx-statwm" style={{ color: c.wmColor }}>{c.wm}</span>
          </div>
        ))}
      </div>

      <div className="tx-filters">
        <div className="tx-selwrap">
          <select value={statusF} onChange={(e) => { setStatusF(e.target.value); setPage(1); }} aria-label="Filter by status">
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>
          <ChevronDown size={15} />
        </div>
        <div className="tx-selwrap">
          <select value={catF} onChange={(e) => { setCatF(e.target.value); setPage(1); }} aria-label="Filter by category">
            <option value="">All Category</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <ChevronDown size={15} />
        </div>
        <div className="tx-selwrap">
          <select value={provF} onChange={(e) => { setProvF(e.target.value); setPage(1); }} aria-label="Filter by provider">
            <option value="">All Providers</option>
            <option value="SMEPlug">SMEPlug</option>
            <option value="MZ Telecoms">MZ Telecoms</option>
          </select>
          <ChevronDown size={15} />
        </div>
        <form className="tx-searchbox" onSubmit={(e) => e.preventDefault()}>
          <Search size={15} />
          <input placeholder="Search service…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search services" />
        </form>
        <button type="button" className="usr-filterbtn" onClick={() => { loadOverview(); notify("Services refreshed"); }}>
          <ListFilter size={15} /> Filter
        </button>
      </div>

      <div className="adm-panel tx-tablepanel">
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr><th>#</th><th>Service</th><th>Category</th><th>Provider(s)</th><th>Price (₦)</th><th>Status</th><th>Success Rate</th><th>Last Used</th><th>Action</th></tr>
            </thead>
            <tbody>
              {!overview && <EmptyRow colSpan={9}>Loading…</EmptyRow>}
              {overview && pageRows.length === 0 && <EmptyRow colSpan={9}>No services match</EmptyRow>}
              {pageRows.map((r, i) => (
                <tr key={r.id}>
                  <td>{(safePage - 1) * perPage + i + 1}</td>
                  <td>
                    <span className="svc-cell">
                      <span className="svc-ava" style={{ background: r.color || "#e9f8ef", color: r.color ? "#fff" : "#067647" }}>
                        {initialsOf(r.name)}
                        {r.logo && (
                          <img src={r.logo} alt="" className="svc-logo" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                        )}
                      </span>
                      {r.name}
                    </span>
                  </td>
                  <td>{r.categoryLabel}</td>
                  <td>Main: {r.provider}</td>
                  <td>{r.priceLabel}</td>
                  <td>
                    {r.enabled
                      ? <span className="txp-status ok"><span className="dot" />Active</span>
                      : <span className="txp-status mut"><span className="dot" />Disabled</span>}
                  </td>
                  <td>{r.successRate == null ? "—" : r.successRate + "%"}</td>
                  <td>{timeAgo(r.lastUsedAt)}</td>
                  <td>
                    <div className="usr-actions">
                      <button type="button" className="usr-iconbtn" aria-label={`Configure ${r.name}`} onClick={scrollToConfig}><Pencil size={14} /></button>
                      <div className="adm-menu-wrap">
                        <button type="button" className="usr-iconbtn" aria-label="More actions" onClick={() => setMenuId(menuId === r.id ? null : r.id)}><EllipsisVertical size={15} /></button>
                        {menuId === r.id && (
                          <div className="adm-menu">
                            <button onClick={() => setRowEnabled(r, !r.enabled)}>
                              {r.enabled ? <><Pause size={14} /> Disable service</> : <><Check size={14} /> Enable service</>}
                            </button>
                            <button onClick={scrollToConfig}>
                              <Settings2 size={14} /> Open configuration
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="tx-pager">
        <span>Showing {showFrom} – {showTo} of {filtered.length} services</span>
        <div className="tx-pagebtns">
          <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
          {pageWindow().map((p, i) =>
            p === "…" ? (
              <span key={"dots" + i} className="tx-pagedots">…</span>
            ) : (
              <button key={p} type="button" className={"tx-pagenum" + (p === safePage ? " active" : "")} onClick={() => setPage(p)}>{p}</button>
            )
          )}
          <button type="button" disabled={safePage >= pages} onClick={() => setPage(safePage + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
          <span className="tx-selwrap tx-perpage">
            <select value={String(perPage)} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }} aria-label="Services per page">
              {[10, 25, 50].map((n) => <option key={n} value={String(n)}>{n}</option>)}
            </select>
            <ChevronDown size={14} />
          </span>
        </div>
      </div>

      <div ref={configRef} className="svc-config-anchor">
        <div className="svcfg-card" style={{ marginTop: 14, marginBottom: 14 }}>
          <div className="svcfg-phead"><h3>Providers</h3></div>
          <div className="svcfg-ptiles">
            <div className="svcfg-ptile">
              <div className="svcfg-ptop">
                <span className="svcfg-mzlogo" aria-hidden="true">
                  <span className="svcfg-mztext">MZ</span>
                  <svg className="svcfg-mzswoosh" viewBox="0 0 46 10" fill="none"><path d="M3 8.5C15 2 31 1.5 43 5.5" stroke="#f79009" strokeWidth="3.5" strokeLinecap="round" /></svg>
                </span>
                <span className="svcfg-pname">MZ Telecoms</span>
                {svcPill(svc.providers.mz)}
                <Toggle checked={svc.providers.mz} disabled={busy} onChange={(v) => major("MZ Telecoms", (d) => { d.providers.mz = v; })} />
              </div>
              <div className="svcfg-pfloat">
                MZ float: <b className={suppliers?.mz?.lowBalance ? "warn" : undefined}>{suppliers ? supplierLine(suppliers.mz) : "\u2026"}</b>
              </div>
              <button type="button" className="svcfg-testbtn" disabled={busy || !suppliers?.mz?.configured} onClick={() => testSupplier("mz")}>
                <RefreshCw size={13} /> Test MZ Connection
              </button>
            </div>
            <div className="svcfg-ptile">
              <div className="svcfg-ptop">
                <span className="svcfg-smlogo" aria-hidden="true">
                  <svg width="30" height="30" viewBox="0 0 48 48"><polygon points="24,3 43,13.5 24,24 5,13.5" fill="#f79009" /><polygon points="5,13.5 24,24 24,45 5,34.5" fill="#dc6803" /><polygon points="43,13.5 24,24 24,45 43,34.5" fill="#b54708" /></svg>
                </span>
                <span className="svcfg-pname">SMEPlug</span>
                {svcPill(svc.providers.smeplug !== false)}
                <Toggle checked={svc.providers.smeplug !== false} disabled={busy} onChange={(v) => major("SMEPlug", (d) => { d.providers.smeplug = v; })} />
              </div>
              <div className="svcfg-pfloat">
                SMEPlug float: <b className={suppliers?.smeplug?.lowBalance ? "warn" : undefined}>{suppliers ? supplierLine(suppliers.smeplug) : "\u2026"}</b>
              </div>
              <button type="button" className="svcfg-testbtn" disabled={busy || !suppliers?.smeplug?.configured} onClick={() => testSupplier("smeplug")}>
                <RefreshCw size={13} /> Test SMEPlug Connection
              </button>
            </div>
          </div>
        </div>

        <div className="svcfg-card">
          <div className="svcfg-shead"><LayoutGrid size={15} /> Services</div>
          <div className="svcfg-groups">
            {sgroup({ icon: <ShoppingCart size={17} />, bg: "#e6f6ee", fg: "#067647", label: "All VTU purchases", on: svc.enabled, onChange: (v) => major("All VTU purchases", (d) => { d.enabled = v; }) })}
            {sgroup({ icon: <Signal size={17} />, bg: "#fff1e5", fg: "#dc6803", label: "Airtime", on: svc.airtime.enabled, onChange: (v) => major("Airtime", (d) => { d.airtime.enabled = v; }), list: NETWORKS_LIST, get: (d) => d.airtime.networks, set: (d, k, v) => { d.airtime.networks[k] = v; } })}
            {sgroup({ icon: <ChartColumn size={17} />, bg: "#dcf5e5", fg: "#027a48", label: "Data", on: svc.data.enabled, onChange: (v) => major("Data bundles", (d) => { d.data.enabled = v; }), list: NETWORKS_LIST, get: (d) => d.data.networks, set: (d, k, v) => { d.data.networks[k] = v; } })}
            {sgroup({ icon: <Tv size={17} />, bg: "#f4e9fd", fg: "#6941c6", label: "Cable TV", on: svc.cable.enabled, onChange: (v) => major("Cable TV", (d) => { d.cable.enabled = v; }), list: CABLE_LIST, get: (d) => d.cable.providers, set: (d, k, v) => { d.cable.providers[k] = v; } })}
            {sgroup({ icon: <Zap size={17} />, bg: "#fff4e0", fg: "#b54708", label: "Electricity", on: svc.electricity.enabled, onChange: (v) => major("Electricity", (d) => { d.electricity.enabled = v; }), list: DISCO_LIST, get: (d) => d.electricity.discos, set: (d, k, v) => { d.electricity.discos[k] = v; } })}
            {sgroup({ icon: <GraduationCap size={17} />, bg: "#e0f5f1", fg: "#0e9384", label: "Exam PINs", on: svc.exam.enabled, onChange: (v) => major("Exam PINs", (d) => { d.exam.enabled = v; }), list: EXAM_LIST, get: (d) => d.exam.products, set: (d, k, v) => { d.exam.products[k] = v; } })}
            {sgroup({ icon: <IdCard size={17} />, bg: "#e0f5f1", fg: "#0e9384", label: "ID slips (NIN)", on: svc.id_slip.enabled, onChange: (v) => major("ID slips", (d) => { d.id_slip.enabled = v; }) })}
          </div>
        </div>
      </div>

      {confirm && (
        <ConfirmModal
          title="Apply this change?"
          text={confirm.text}
          confirmLabel="Apply"
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => { confirm.apply(); setConfirm(null); }}
        />
      )}
    </>
  );
}

/* --------------------------------------------------------------- Gateways */

export function GatewaysSection({ notify, fail }: SectionProps) {
  const [list, setList] = useState<any[] | null>(null);
  const [toggles, setToggles] = useState<Record<string, { enabled: boolean; primary: boolean }>>({});
  const [testMsg, setTestMsg] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; text: string; apply: () => void } | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api("/api/admin/gateways");
      setList(d.gateways || []);
      const t: Record<string, { enabled: boolean; primary: boolean }> = {};
      for (const g of d.gateways || []) t[g.id] = { enabled: g.enabled, primary: g.primary };
      setToggles(t);
    } catch (e) {
      fail(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { load(); }, [load]);

  async function applyToggles(next: Record<string, { enabled: boolean; primary: boolean }>) {
    setBusy("save");
    try {
      const r = await saveSettings("gateways", {
        paystack: next.paystack || { enabled: true, primary: true },
        palmpay: next.palmpay || { enabled: true, primary: false },
      });
      setToggles({
        paystack: r.value.paystack,
        palmpay: r.value.palmpay,
      });
      notify("Saved");
      load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  function onToggle(g: any, v: boolean) {
    const next = clone(toggles);
    next[g.id] = { ...(next[g.id] || {}), enabled: v };
    if (!v) {
      setConfirm({
        title: `Disable ${g.name}?`,
        text: "New payments via this gateway will be blocked. Existing records are unaffected.",
        apply: () => applyToggles(next),
      });
    } else {
      applyToggles(next);
    }
  }

  function setPrimary(g: any) {
    const next = clone(toggles);
    for (const k of Object.keys(next)) next[k] = { ...next[k], primary: k === g.id };
    applyToggles(next);
  }

  async function test(g: any) {
    setBusy(`test-${g.id}`);
    try {
      const r = await api("/api/admin/gateways", { method: "POST", body: JSON.stringify({ action: "test", gateway: g.id }) });
      setTestMsg((m) => ({ ...m, [g.id]: r.message }));
      notify(r.message);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  if (!list) return <div className="adm-card"><LoadingBlock label="Loading gateways…" /></div>;

  const gwBrand: Record<string, { ini: string; color: string }> = {
    paystack: { ini: "PS", color: "#12b76a" },
    palmpay: { ini: "PP", color: "#067647" },
  };
  const gwInitials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const configuredCount = list.filter((g) => g.configured).length;
  const enabledCount = list.filter((g) => g.configured && toggles[g.id]?.enabled).length;
  const recentVolume = list.reduce((s, g) => s + (g.recent || []).reduce((a: number, t: any) => a + Number(t.amount || 0), 0), 0);

  return (
    <>
      <div className="cfg-head">
        <div className="cfg-titlebox">
          <span className="cfg-titleico"><CreditCard size={17} /></span>
          <h2 className="cfg-title">Payment Gateways</h2>
        </div>
        <div className="cfg-actions">
          <button type="button" className="cfg-btn-ghost" onClick={load}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>

            <div className="tx-statgrid">
        {[
          {
            bg: "#e9f8ef", icoBg: "#12b76a", ico: <CreditCard size={19} />, wm: <CreditCard size={58} />, wmColor: "#067647",
            value: String(list.length), label: "Total Gateways", note: "wallet funding methods",
          },
          {
            bg: "#e6f6ee", icoBg: "#12b76a", ico: <CircleCheck size={19} />, wm: <CircleCheck size={58} />, wmColor: "#067647",
            value: String(configuredCount), label: "Configured", note: "API keys present",
          },
          {
            bg: "#e3f6f0", icoBg: "#067647", ico: <Play size={19} />, wm: <Play size={58} />, wmColor: "#067647",
            value: String(enabledCount), label: "Accepting Payments", note: "enabled gateways",
          },
          {
            bg: "#fff3e0", icoBg: "#f79009", ico: <Wallet size={19} />, wm: <Wallet size={58} />, wmColor: "#b54708",
            value: formatNgn(recentVolume), label: "Recent Funding Volume", note: "latest deposits per gateway",
          },
        ].map((c) => (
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

      {list.map((g) => (
        <div className="pg2-card" key={g.id} style={{ opacity: g.configured ? 1 : 0.75 }}>
          <div className="pg2-gwhead">
            <span className="svc-cell">
              <span className="svc-ava" style={{ background: gwBrand[g.id]?.color || "#067647" }}>{gwBrand[g.id]?.ini || gwInitials(g.name)}</span>
              <span className="grow">
                <span className="pg2-name">{g.name}</span>
                {g.primary && <span className="txp-status ok" style={{ marginLeft: 8 }}><span className="dot" />Primary</span>}
              </span>
            </span>
            <span className={`txp-status ${g.configured ? "ok" : "mut"}`}><span className="dot" />{g.configured ? "Configured" : "Not configured"}</span>
            {g.configured && (
              <Toggle checked={!!toggles[g.id]?.enabled} disabled={busy !== null} onChange={(v) => onToggle(g, v)} />
            )}
          </div>
          {g.configured ? (
            <>
              <div className="pg2-kvrow"><span>Mode</span><span className="pg2-val">{g.mode}</span></div>
              <div className="pg2-kvrow"><span>API key</span><span className="pg2-val mono">{g.maskedKey}</span></div>
              <div className="pg2-kvrow">
                <span>Status</span>
                <span className="pg2-val">{toggles[g.id]?.enabled ? "Accepting payments" : "Payments blocked"}</span>
              </div>
              {g.id === "paystack" && g.paystackDetail && (
                <>
                  <div className="pg2-kvrow"><span>Environment</span><span className="pg2-val">{g.paystackDetail.environment === "test" ? "Test (sandbox)" : "Live"}</span></div>
                  <div className="pg2-kvrow"><span>Public key</span><span className="pg2-val">{g.paystackDetail.publicKeyConfigured ? "Configured" : "Not configured"}</span></div>
                  <div className="pg2-kvrow"><span>Secret key</span><span className="pg2-val">Configured (server-only)</span></div>
                  <div className="pg2-kvrow"><span>Webhook</span><span className="pg2-val">{g.paystackDetail.webhookStatus}{g.paystackDetail.webhookSecretConfigured ? " · separate signing secret set" : ""}</span></div>
                  <div className="pg2-kvrow"><span>Bank-transfer accounts (DVA)</span><span className="pg2-val">{g.paystackDetail.dvaReady ? "Ready" : `Not ready — ${g.paystackDetail.dvaReadyReason || "check configuration"}`}</span></div>
                  <div className="pg2-kvrow"><span>Supported banks</span><span className="pg2-val">{g.paystackDetail.supportedBanks?.length ? g.paystackDetail.supportedBanks.join(", ") : "—"}</span></div>
                  <div className="pg2-kvrow"><span>Allocated accounts</span><span className="pg2-val">{g.paystackDetail.allocatedAccounts} active{g.paystackDetail.failedAllocations ? ` · ${g.paystackDetail.failedAllocations} failed` : ""}</span></div>
                  <div className="pg2-kvrow"><span>Transfer deposits</span><span className="pg2-val">{g.paystackDetail.depositsSuccessful} successful · {g.paystackDetail.depositsFailed} failed · {formatNgn(Number(g.paystackDetail.depositsVolumeNgn || 0))}</span></div>
                  <div className="pg2-kvrow"><span>Last successful webhook</span><span className="pg2-val">{g.paystackDetail.lastSuccessfulWebhookAt ? fmtDate(g.paystackDetail.lastSuccessfulWebhookAt) : "—"}</span></div>
                </>
              )}
              <div className="adm-actions" style={{ marginTop: 12 }}>
                <button type="button" className="cfg-btn" onClick={() => test(g)} disabled={busy === `test-${g.id}`}>
                  <RefreshCw size={14} /> {busy === `test-${g.id}` ? "Testing…" : "Test connection"}
                </button>
                {!g.primary && toggles[g.id]?.enabled && (
                  <button type="button" className="cfg-btn-ghost" onClick={() => setPrimary(g)} disabled={busy === "save"}>Set as primary</button>
                )}
              </div>
              {testMsg[g.id] && <p className="prv2-msg ok">{testMsg[g.id]}</p>}
              {g.recent?.length > 0 && (
                <div className="adm-tablewrap" style={{ marginTop: 12 }}>
                  <table className="pg2-table">
                    <thead><tr><th>Reference</th><th>Amount</th><th>Date</th></tr></thead>
                    <tbody>
                      {g.recent.slice(0, 5).map((t: any) => (
                        <tr key={t.reference}>
                          <td className="mono">{t.reference}</td>
                          <td>{formatNgn(Number(t.amount))}</td>
                          <td>{fmtDate(t.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : null}
        </div>
      ))}

      {confirm && (
        <ConfirmModal
          title={confirm.title}
          text={confirm.text}
          confirmLabel="Disable gateway"
          danger
          busy={busy === "save"}
          onCancel={() => setConfirm(null)}
          onConfirm={() => { confirm.apply(); setConfirm(null); }}
        />
      )}
    </>
  );
}

/* ---------------------------------------------------------------- Website */

const HOME_SECTION_LABELS: [string, string][] = [
  ["airtimeData", "Airtime & data"], ["bills", "Bills"], ["wallet", "Wallet funding"],
  ["pin", "Exam PIN"], ["future", "Coming soon"], ["api", "Developer API"], ["trust", "Trust"],
];

type WebsiteTab = "content" | "banners" | "sections" | "contact" | "legal" | "faqs" | "preview";

export function WebsiteSection({ notify, fail }: SectionProps) {
  const [draft, setDraft] = useState<any>(null);
  const [faqs, setFaqs] = useState<any[]>([]);
  const [banners, setBanners] = useState<any[]>([]);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [bannerUrl, setBannerUrl] = useState("");
  const bannerFileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<WebsiteTab>("content");
  const [busy, setBusy] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const publishedRef = useRef<string>("");

  const load = useCallback(async () => {
    try {
      const d = await api("/api/admin/settings");
      setDraft(d.website_draft);
      setFaqs(d.website_faqs || []);
      setBanners(Array.isArray(d.home_banners) ? d.home_banners : []);
      publishedRef.current = JSON.stringify(d.website_published || {});
    } catch (e) {
      fail(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { load(); }, [load]);

  function update(fn: (d: any) => void) {
    setDraft((prev: any) => {
      const n = clone(prev);
      fn(n);
      return n;
    });
  }

  async function save(publish: boolean) {
    setBusy(true);
    try {
      await saveSettings("website_draft", draft);
      await saveSettings("website_faqs", faqs);
      if (publish) await saveSettings("website_published", draft);
      notify(publish ? "Published — live now" : "Draft saved");
      load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setConfirmPublish(false);
    }
  }

  async function persistBanners(next: any[]) {
    setBanners(next);
    setBannerBusy(true);
    try {
      await saveSettings("home_banners", next);
      notify("Banners saved — live on the customer home page");
    } catch (e) {
      fail(e);
      load();
    } finally {
      setBannerBusy(false);
    }
  }

  async function uploadBanner(file: File) {
    setBannerBusy(true);
    try {
      const headers = await authHeaders();
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/banners", { method: "POST", headers, body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
      const next = [...banners, { imageUrl: data.url, title: "", link: "" }];
      await saveSettings("home_banners", next);
      setBanners(next);
      notify("Banner uploaded — live on the customer home page");
    } catch (e) {
      fail(e);
    } finally {
      setBannerBusy(false);
      if (bannerFileRef.current) bannerFileRef.current.value = "";
    }
  }

  function moveBanner(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= banners.length) return;
    const next = [...banners];
    [next[i], next[j]] = [next[j], next[i]];
    persistBanners(next);
  }

  if (!draft) return <div className="adm-card"><LoadingBlock label="Loading website settings…" /></div>;

  const dirty = JSON.stringify(draft) !== publishedRef.current;
  const field = (label: string, el: React.ReactNode) => (
    <div className="adm-field" key={label}><label>{label}</label>{el}</div>
  );
  const txt = (value: string, on: (v: string) => void, ph = "") => (
    <input className="input" value={value} placeholder={ph} onChange={(e) => on(e.target.value)} />
  );
  const ta = (value: string, on: (v: string) => void, rows = 3, ph = "") => (
    <textarea className="input" rows={rows} value={value} placeholder={ph} onChange={(e) => on(e.target.value)} />
  );

  const tabs: [WebsiteTab, string][] = [
    ["content", "Content"], ["banners", "Home Banners"], ["sections", "Sections"], ["contact", "Contact & SEO"],
    ["legal", "Legal"], ["faqs", "FAQs"], ["preview", "Preview"],
  ];

  const sectionsLive = HOME_SECTION_LABELS.filter(([k]) => draft.homeSections?.[k]).length;

  return (
    <>
      <div className="cfg-head">
        <div className="cfg-titlebox">
          <span className="cfg-titleico"><Globe size={17} /></span>
          <h2 className="cfg-title">Website Management</h2>
        </div>
        <div className="cfg-actions">
          {dirty && <span className="txp-status warn"><span className="dot" />Unpublished changes</span>}
          <button type="button" className="cfg-btn-ghost" onClick={() => save(false)} disabled={busy}>Save draft</button>
          <button type="button" className="cfg-btn" onClick={() => setConfirmPublish(true)} disabled={busy}>Publish</button>
        </div>
      </div>

            <div className="tx-statgrid">
        {[
          {
            bg: "#e9f8ef", icoBg: "#12b76a", ico: <LayoutGrid size={19} />, wm: <LayoutGrid size={58} />, wmColor: "#067647",
            value: `${sectionsLive}/${HOME_SECTION_LABELS.length}`, label: "Sections Live", note: "visible on the homepage",
          },
          {
            bg: "#e6f6ee", icoBg: "#12b76a", ico: <FileText size={19} />, wm: <FileText size={58} />, wmColor: "#067647",
            value: String(faqs.length), label: "FAQs", note: "questions in the current draft",
          },
          {
            bg: "#fff3e0", icoBg: "#f79009", ico: <Megaphone size={19} />, wm: <Megaphone size={58} />, wmColor: "#b54708",
            value: draft.announcement?.enabled ? "On" : "Off", label: "Announcement Bar", note: draft.announcement?.enabled ? "shown in current draft" : "hidden in current draft",
          },
          {
            bg: "#f4e9fd", icoBg: "#6941c6", ico: <Tag size={19} />, wm: <Tag size={58} />, wmColor: "#6941c6",
            value: draft.promo?.enabled ? "On" : "Off", label: "Promo Banner",
            note: draft.promo?.enabled ? (draft.promo?.imageUrl ? "image set" : "no image set") : "hidden in current draft",
          },
        ].map((c) => (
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
      <div className="pg2-tabs">
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === "content" && (
        <>
          {field("Hero title (one line per row)", ta(draft.heroTitle, (v) => update((d) => { d.heroTitle = v; }), 3))}
          {field("Hero subtitle", ta(draft.heroSubtitle, (v) => update((d) => { d.heroSubtitle = v; }), 2))}
          {field("Hero button text", txt(draft.heroButton, (v) => update((d) => { d.heroButton = v; })))}
          <div className="pg2-svcrow">
            <div className="grow"><span className="pg2-rowlabel">Announcement bar</span></div>
            <Toggle small checked={draft.announcement.enabled} onChange={(v) => update((d) => { d.announcement.enabled = v; })} />
          </div>
          {draft.announcement.enabled && field("Announcement text", txt(draft.announcement.text, (v) => update((d) => { d.announcement.text = v; })))}
          <div className="pg2-svcrow">
            <div className="grow"><span className="pg2-rowlabel">Promo banner</span></div>
            <Toggle small checked={draft.promo.enabled} onChange={(v) => update((d) => { d.promo.enabled = v; })} />
          </div>
          {draft.promo.enabled && (
            <>
              {field("Promo image URL", txt(draft.promo.imageUrl, (v) => update((d) => { d.promo.imageUrl = v; })))}
              {field("Promo link URL", txt(draft.promo.linkUrl, (v) => update((d) => { d.promo.linkUrl = v; })))}
            </>
          )}
          {field("Logo URL (blank = default)", txt(draft.logoUrl, (v) => update((d) => { d.logoUrl = v; })))}
          {field("Brand colour", (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="color" value={/^#[0-9a-fA-F]{6}$/.test(draft.brandColor) ? draft.brandColor : "#0a7d4f"}
                onChange={(e) => update((d) => { d.brandColor = e.target.value; })}
                style={{ width: 44, height: 36, padding: 2 }}
              />
              <input className="input" value={draft.brandColor} placeholder="#0a7d4f"
                onChange={(e) => update((d) => { d.brandColor = e.target.value; })} style={{ maxWidth: 140 }} />
            </div>
          ))}
        </>
      )}

      {tab === "sections" && HOME_SECTION_LABELS.map(([k, label]) => (
        <div className="pg2-svcrow" key={k}>
          <div className="grow"><span className="pg2-rowlabel">{label}</span></div>
          <Pill tone={draft.homeSections[k] ? "ok" : "mut"}>{draft.homeSections[k] ? "Shown" : "Hidden"}</Pill>
          <Toggle small checked={!!draft.homeSections[k]} onChange={(v) => update((d) => { d.homeSections[k] = v; })} />
        </div>
      ))}

      {tab === "contact" && (
        <>
          {field("Support WhatsApp (digits, with country code)", txt(draft.contact.whatsapp, (v) => update((d) => { d.contact.whatsapp = v; }), "2348012345678"))}
          {field("Contact email", txt(draft.contact.email, (v) => update((d) => { d.contact.email = v; }), "support@1plug.ng"))}
          {field("Community URL", txt(draft.contact.communityUrl, (v) => update((d) => { d.contact.communityUrl = v; })))}
          {field("X (Twitter) URL", txt(draft.socials.twitter, (v) => update((d) => { d.socials.twitter = v; })))}
          {field("Instagram URL", txt(draft.socials.instagram, (v) => update((d) => { d.socials.instagram = v; })))}
          {field("Facebook URL", txt(draft.socials.facebook, (v) => update((d) => { d.socials.facebook = v; })))}
          {field("Telegram URL", txt(draft.socials.telegram, (v) => update((d) => { d.socials.telegram = v; })))}
          {field("LinkedIn URL", txt(draft.socials.linkedin, (v) => update((d) => { d.socials.linkedin = v; })))}
          {field("SEO title", txt(draft.seo.title, (v) => update((d) => { d.seo.title = v; })))}
          {field("SEO description", ta(draft.seo.description, (v) => update((d) => { d.seo.description = v; }), 2))}
        </>
      )}

      {tab === "legal" && (
        <>
          {field("Terms & Conditions (blank = default)", ta(draft.legal.termsText, (v) => update((d) => { d.legal.termsText = v; }), 12))}
          {field("Privacy Policy (blank = default)", ta(draft.legal.privacyText, (v) => update((d) => { d.legal.privacyText = v; }), 12))}
        </>
      )}

      {tab === "faqs" && (
        <>
          {faqs.map((f, i) => (
            <div className="adm-field" key={i}>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                <div style={{ flex: 1 }}>
                  <input className="input" value={f.q} placeholder="Question" style={{ marginBottom: 6 }}
                    onChange={(e) => setFaqs((prev) => prev.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                  <textarea className="input" rows={2} value={f.a} placeholder="Answer"
                    onChange={(e) => setFaqs((prev) => prev.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
                </div>
                <button className="adm-icon-btn" aria-label="Remove FAQ" onClick={() => setFaqs((prev) => prev.filter((_, j) => j !== i))}>
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
          <button type="button" className="cfg-btn-ghost" onClick={() => setFaqs((prev) => [...prev, { q: "", a: "" }])}>
            <Plus size={14} /> Add FAQ
          </button>
        </>
      )}

      {tab === "banners" && (
        <>
          <p style={{ fontSize: 13, color: "#475467", margin: "0 0 12px" }}>
            Full-width ad slides shown at the top of the customer dashboard home page. Recommended size
            1344 × 756 (16:9), JPG/PNG/WEBP up to 3 MB. Up to 12 banners. Changes go live immediately.
          </p>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
            <input
              ref={bannerFileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: "none" }}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadBanner(f); }}
            />
            <button
              type="button"
              className="cfg-btn"
              disabled={bannerBusy || banners.length >= 12}
              onClick={() => bannerFileRef.current?.click()}
            >
              <Upload size={14} /> {bannerBusy ? "Working…" : "Upload banner image"}
            </button>
            <input
              className="input"
              style={{ flex: 1, minWidth: 220 }}
              placeholder="…or paste an image URL (https://…)"
              value={bannerUrl}
              onChange={(e) => setBannerUrl(e.target.value)}
            />
            <button
              type="button"
              className="cfg-btn-ghost"
              disabled={bannerBusy || banners.length >= 12 || !bannerUrl.trim()}
              onClick={() => {
                const u = bannerUrl.trim();
                if (!u.startsWith("/") && !/^https:\/\//i.test(u)) { fail(new Error("Enter a valid image URL starting with https://")); return; }
                void persistBanners([...banners, { imageUrl: u, title: "", link: "" }]);
                setBannerUrl("");
              }}
            >
              <Plus size={14} /> Add URL
            </button>
          </div>

          {banners.length === 0 && (
            <div className="adm-empty" style={{ padding: "18px 0" }}>
              <ImagePlus size={22} style={{ marginBottom: 6 }} />
              <div>No custom banners yet — the bundled promo set is showing. Upload your first banner above.</div>
            </div>
          )}

          {banners.map((b: any, i: number) => (
            <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 0", borderTop: "1px solid #eaecf0" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={b.imageUrl} alt="" style={{ width: 168, height: 94, objectFit: "cover", borderRadius: 8, flex: "none", background: "#0a3d2c" }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <input
                  className="input"
                  style={{ marginBottom: 6 }}
                  placeholder="Title / alt text (e.g. Buy data at best rates)"
                  defaultValue={b.title || ""}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v !== (b.title || "")) void persistBanners(banners.map((x: any, j: number) => (j === i ? { ...x, title: v } : x)));
                  }}
                />
                <select
                  className="input"
                  value={b.link || ""}
                  aria-label="Banner tap action"
                  onChange={(e) => void persistBanners(banners.map((x: any, j: number) => (j === i ? { ...x, link: e.target.value } : x)))}
                >
                  {HOME_BANNER_LINK_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <div style={{ fontSize: 11, color: "#98a2b3", marginTop: 4, wordBreak: "break-all" }}>{b.imageUrl}</div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "none" }}>
                <button type="button" className="adm-icon-btn" aria-label="Move banner up" title="Move up" disabled={bannerBusy || i === 0} onClick={() => moveBanner(i, -1)}>
                  <ArrowUp size={15} />
                </button>
                <button type="button" className="adm-icon-btn" aria-label="Move banner down" title="Move down" disabled={bannerBusy || i === banners.length - 1} onClick={() => moveBanner(i, 1)}>
                  <ArrowDown size={15} />
                </button>
                <button type="button" className="adm-icon-btn" aria-label="Delete banner" title="Delete" disabled={bannerBusy} onClick={() => void persistBanners(banners.filter((_: any, j: number) => j !== i))}>
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === "preview" && (
        <div>
          <div className="adm-preview">
            {draft.announcement.enabled && draft.announcement.text && (
              <div style={{ fontSize: 12, fontWeight: 500, color: "#0a5c3a", marginBottom: 14 }}>{draft.announcement.text}</div>
            )}
            <h2 style={{ fontSize: 26, lineHeight: 1.2, margin: "0 0 10px", whiteSpace: "pre-line" }}>{draft.heroTitle}</h2>
            <p style={{ color: "#5b6b62", margin: "0 0 18px" }}>{draft.heroSubtitle}</p>
            <span className="btn adm-btn-sm" style={{ background: draft.brandColor || undefined, pointerEvents: "none" }}>{draft.heroButton}</span>
            {draft.promo.enabled && draft.promo.imageUrl && (
              <div style={{ marginTop: 18 }}><img src={draft.promo.imageUrl} alt="" style={{ maxWidth: "100%", borderRadius: 12 }} /></div>
            )}
          </div>
          <div className="adm-actions" style={{ marginTop: 12 }}>
            <a className="cfg-btn-ghost" href="/" target="_blank" rel="noreferrer"><Globe size={14} /> Open live site</a>
          </div>
        </div>
      )}

      {confirmPublish && (
        <ConfirmModal
          title="Publish website changes?"
          text="The draft content, FAQs and settings go live on the site immediately."
          confirmLabel="Publish"
          busy={busy}
          onCancel={() => setConfirmPublish(false)}
          onConfirm={() => save(true)}
        />
      )}
    </div>
    </>
  );
}

/* --------------------------------------------------------------- Security */

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin", admin: "Admin", finance: "Finance", support: "Support",
};


function BlockedSignupsCard() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api("/api/admin/blocked-signups").then(setData).catch((e) => setErr(e?.message || "Failed to load"));
  }, []);
  return (
    <div className="pg2-card">
      <div className="pg2-chead"><span className="pg2-ico"><Ban size={15} /></span><h3>Blocked signups</h3></div>
      <p className="pg2-note">
        Total: <b>{data ? data.total : "…"}</b> · Last 24h: <b>{data ? data.last24h : "…"}</b>
        {data && (data.topDomains || []).length > 0 && (
          <> · Top domains: {(data.topDomains || []).map((d: any) => `${d.domain} (${d.count})`).join(", ")}</>
        )}
      </p>
      {err ? (
        <p className="adm-card-note" style={{ color: "#b42318" }}>{err}</p>
      ) : (
        <div className="adm-tablewrap adm-scroll">
          <table className="pg2-table">
            <thead><tr><th>Time</th><th>Email</th><th>Domain</th><th>Source</th></tr></thead>
            <tbody>
              {(!data || (data.attempts || []).length === 0) && <EmptyRow colSpan={4}>{data ? "No blocked signups recorded yet" : "Loading…"}</EmptyRow>}
              {(data?.attempts || []).map((a: any) => (
                <tr key={a.id}>
                  <td>{fmtDate(a.created_at)}</td>
                  <td className="mono">{a.email}</td>
                  <td>{a.domain}</td>
                  <td>{a.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function SecuritySection({ notify, fail }: SectionProps) {
  const [data, setData] = useState<any>(null);
  const [settings, setSettings] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<{ title: string; text: string; label?: string; danger?: boolean; apply: () => void } | null>(null);
  const [auditFilter, setAuditFilter] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState("admin");
  const [enroll, setEnroll] = useState<{ factorId: string; secret: string; uri: string } | null>(null);
  const [enrollCode, setEnrollCode] = useState("");
  const [enrollBusy, setEnrollBusy] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [sec, set] = await Promise.all([api("/api/admin/security"), api("/api/admin/settings")]);
      setData(sec);
      setSettings(set);
    } catch (e) {
      fail(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  if (!data || !settings) return <div className="adm-card cfg-card"><LoadingBlock label="Loading security…" /></div>;

  const isSuper = data.me?.role === "super_admin";
  const myEmail = data.me?.email || "";
  const admins = data.admins || [];

  const rosterNow = () => (settings.admin_accounts || []).map((a: any) => ({ email: a.email, role: a.role, disabled: a.disabled }));

  async function saveRoster(list: any[], msg = "Saved") {
    setBusy(true);
    try {
      const r = await saveSettings("admin_accounts", list);
      setSettings((s: any) => ({ ...s, admin_accounts: r.value }));
      notify(msg);
      loadAll();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  function ask(title: string, text: string, apply: () => void, danger = false, label = "Confirm") {
    setConfirm({ title, text, apply, danger, label });
  }

  function setRole(email: string, role: string) {
    saveRoster(rosterNow().map((a: any) => (a.email === email ? { ...a, role } : a)));
  }

  function toggleDisabled(a: any) {
    const flip = () => saveRoster(rosterNow().map((x: any) => (x.email === a.email ? { ...x, disabled: !x.disabled } : x)));
    if (!a.disabled) ask("Disable this admin?", `${a.email} loses panel access immediately.`, flip, true, "Disable");
    else flip();
  }

  function removeAdmin(a: any) {
    ask("Remove this admin?", `${a.email} is removed from the roster and loses panel access.`, () =>
      saveRoster(rosterNow().filter((x: any) => x.email !== a.email)), true, "Remove");
  }

  async function resetTwoFactor(a: any) {
    setBusy(true);
    try {
      const r = await api("/api/admin/security", { method: "POST", body: JSON.stringify({ action: "reset2fa", email: a.email }) });
      notify(r.message || "Two-factor reset");
      loadAll();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  function addAdmin() {
    const email = newEmail.trim().toLowerCase();
    if (!/.+@.+\..+/.test(email)) { fail(new Error("Enter a valid admin email")); return; }
    if (rosterNow().some((a: any) => a.email === email)) { fail(new Error("That email is already an admin")); return; }
    saveRoster([...rosterNow(), { email, role: newRole, disabled: false }], "Admin added");
    setNewEmail("");
  }


  /* 2FA self-service */
  async function enrollStart() {
    const sb = supabaseBrowser();
    if (!sb) return;
    setEnrollBusy(true);
    const { data: d, error } = await sb.auth.mfa.enroll({ factorType: "totp" });
    setEnrollBusy(false);
    if (error || !d) { fail(error || new Error("Enrolment failed")); return; }
    setEnroll({ factorId: d.id, secret: d.totp.secret, uri: d.totp.uri });
    setEnrollCode("");
  }

  async function enrollVerify() {
    const sb = supabaseBrowser();
    if (!sb || !enroll) return;
    setEnrollBusy(true);
    try {
      const { data: ch, error: chErr } = await sb.auth.mfa.challenge({ factorId: enroll.factorId });
      if (chErr || !ch) throw chErr || new Error("Challenge failed");
      const { error } = await sb.auth.mfa.verify({ factorId: enroll.factorId, challengeId: ch.id, code: enrollCode.trim() });
      if (error) throw error;
      setEnroll(null);
      notify("Two-factor authentication is on");
      loadAll();
    } catch (e) {
      fail(e);
    } finally {
      setEnrollBusy(false);
    }
  }

  async function unenroll() {
    const sb = supabaseBrowser();
    if (!sb) return;
    ask("Turn off two-factor?", "You will only need your password at the next login. Super Admins can turn this back on for you by resetting 2FA.", async () => {
      setBusy(true);
      try {
        const { data: factors } = await sb.auth.mfa.listFactors();
        const f = factors?.totp?.find((x) => x.status === "verified");
        if (!f) throw new Error("No active factor found");
        const { error } = await sb.auth.mfa.unenroll({ factorId: f.id });
        if (error) throw error;
        notify("Two-factor turned off");
        loadAll();
      } catch (e) {
        fail(e);
      } finally {
        setBusy(false);
      }
    }, true, "Turn off");
  }

  async function signOutEverywhere() {
    const sb = supabaseBrowser();
    if (sb) await sb.auth.signOut({ scope: "global" }).catch(() => {});
    window.location.href = "/admin/login";
  }

  const myAdmin = admins.find((a: any) => a.email === myEmail);
  const filteredAudit = (data.audit || []).filter((r: any) => {
    const q = auditFilter.trim().toLowerCase();
    if (!q) return true;
    return `${r.actor_email} ${r.action} ${r.target}`.toLowerCase().includes(q);
  });

  function exportAudit() {
    const head = "time,admin,role,action,target";
    const csvesc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = (data.audit || []).map((r: any) => [r.created_at, r.actor_email, r.actor_role, r.action, r.target].map(csvesc).join(","));
    downloadBlob(new Blob([[head, ...lines].join("\r\n")], { type: "text/csv" }), "1plug-audit-log.csv");
  }


  return (
    <>
      <div className="cfg-head">
        <div className="cfg-titlebox">
          <span className="cfg-titleico"><ShieldCheck size={17} /></span>
          <h2 className="cfg-title">Security &amp; Admins</h2>
        </div>
        <div className="cfg-actions">
          <button type="button" className="cfg-btn-ghost" onClick={loadAll}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>

            <div className="tx-statgrid">
        {[
          {
            bg: "#e9f8ef", icoBg: "#12b76a", ico: <ShieldCheck size={19} />, wm: <ShieldCheck size={58} />, wmColor: "#067647",
            value: String(admins.length), label: "Admin Accounts", note: "with panel access",
          },
          {
            bg: "#e6f6ee", icoBg: "#12b76a", ico: <Smartphone size={19} />, wm: <Smartphone size={58} />, wmColor: "#067647",
            value: String(admins.filter((a: any) => a.twoFactor).length), label: "2FA Enabled",
            note: `of ${admins.length} admins`,
          },
          {
            bg: "#fdecea", icoBg: "#f04438", ico: <Ban size={19} />, wm: <Ban size={58} />, wmColor: "#b42318",
            value: String(admins.filter((a: any) => a.disabled).length), label: "Disabled Admins", note: "panel access revoked",
          },
          {
            bg: "#fff3e0", icoBg: "#f79009", ico: <AlertTriangle size={19} />, wm: <AlertTriangle size={58} />, wmColor: "#b54708",
            value: String(data.failed24h ?? 0), label: "Failed Logins · 24h", note: "failed sign-in attempts",
          },
        ].map((c) => (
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

      {data.alerts?.length > 0 && (
        <div className="pg2-card">
          <div className="pg2-chead"><span className="pg2-ico"><ShieldCheck size={15} /></span><h3>Security alerts</h3></div>
          {data.alerts.map((a: any, i: number) => (
            <div className="adm-alert-row" key={i}>
              <span className={`adm-alert-dot ${a.tone}`} />
              <span>{a.text}</span>
            </div>
          ))}
        </div>
      )}

      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><ShieldCheck size={15} /></span><h3>Admin accounts</h3></div>
        <p className="pg2-note">You: <span className="pg2-strong">{myEmail}</span> · {ROLE_LABELS[data.me?.role] || data.me?.role}</p>
        <div className="adm-tablewrap">
          <table className="pg2-table">
            <thead><tr><th>Email</th><th>Role</th><th>2FA</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead>
            <tbody>
              {admins.map((a: any) => (
                <tr key={a.email}>
                  <td>{a.email}{a.source === "env" && <div className="adm-cellsub">Env allowlist</div>}</td>
                  <td>
                    {isSuper && !a.disabled ? (
                      <select className="input adm-sel adm-sel-sm" value={a.role} onChange={(e) => setRole(a.email, e.target.value)} disabled={busy}>
                        {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    ) : (
                      ROLE_LABELS[a.role] || a.role
                    )}
                  </td>
                  <td><span className={`txp-status ${a.twoFactor ? "ok" : "warn"}`}><span className="dot" />{a.twoFactor ? "On" : "Off"}</span></td>
                  <td><span className={`txp-status ${a.disabled ? "bad" : "ok"}`}><span className="dot" />{a.disabled ? "Disabled" : "Active"}</span></td>
                  <td>{a.lastSignIn ? fmtDate(a.lastSignIn) : "—"}</td>
                  <td>
                    <div className="adm-actions">
                      {isSuper && (
                        <>
                          {a.twoFactor && a.userId && (
                            <button className="cfg-btn-ghost" disabled={busy}
                              onClick={() => ask("Reset two-factor?", `Remove ${a.email}'s authenticator. They re-enrol at next login.`, () => resetTwoFactor(a), true, "Reset 2FA")}>
                              <KeyRound size={13} /> Reset 2FA
                            </button>
                          )}
                          <button className="cfg-btn-ghost" disabled={busy} onClick={() => toggleDisabled(a)}>
                            <Ban size={13} /> {a.disabled ? "Enable" : "Disable"}
                          </button>
                          {a.source === "roster" && (
                            <button className="cfg-btn-ghost" disabled={busy} onClick={() => removeAdmin(a)}>
                              <Trash2 size={13} /> Remove
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {isSuper && (
          <form className="adm-actions" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); addAdmin(); }}>
            <input className="input adm-grow" type="email" placeholder="New admin email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            <select className="input adm-sel" value={newRole} onChange={(e) => setNewRole(e.target.value)}>
              {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <button type="submit" className="cfg-btn" disabled={busy}><Plus size={14} /> Add admin</button>
          </form>
        )}
      </div>

      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><Smartphone size={15} /></span><h3>Two-factor authentication</h3></div>
        {myAdmin?.twoFactor && !enroll ? (
          <>
            <div className="pg2-kvrow"><span>Your 2FA</span><span className="txp-status ok"><span className="dot" />On</span></div>
            <div className="adm-actions" style={{ marginTop: 10 }}>
              <button className="cfg-btn-ghost" onClick={unenroll} disabled={busy}>Turn off</button>
            </div>
          </>
        ) : enroll ? (
          <>
            <p className="adm-card-note">Enter the 6-digit code from your authenticator app:</p>
            <div className="pg2-kvrow"><span>Secret</span><span className="pg2-val mono">{enroll.secret}</span></div>
            <div className="adm-actions" style={{ marginTop: 10 }}>
              <input className="input" inputMode="numeric" maxLength={6} placeholder="6-digit code" value={enrollCode}
                onChange={(e) => setEnrollCode(e.target.value.replace(/\D/g, ""))} style={{ maxWidth: 160 }} />
              <button className="cfg-btn" onClick={enrollVerify} disabled={enrollBusy || enrollCode.length !== 6}>
                {enrollBusy ? "Verifying…" : "Activate 2FA"}
              </button>
              <button className="cfg-btn-ghost" onClick={() => setEnroll(null)} disabled={enrollBusy}>Cancel</button>
            </div>
          </>
        ) : (
          <>
            <div className="pg2-kvrow"><span>Your 2FA</span><span className="txp-status warn"><span className="dot" />Off</span></div>
            <div className="adm-actions" style={{ marginTop: 10 }}>
              <button className="cfg-btn" onClick={enrollStart} disabled={enrollBusy || busy}>
                <Smartphone size={14} /> {enrollBusy ? "Starting…" : "Enable with authenticator app"}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><LogOut size={15} /></span><h3>Sessions</h3></div>
        <div className="pg2-kvrow"><span>This device</span><span className="pg2-val">{myEmail}</span></div>
        <div className="adm-actions" style={{ marginTop: 10 }}>
          <button className="cfg-btn-ghost" onClick={signOutEverywhere}><LogOut size={14} /> Sign out everywhere</button>
        </div>
        <div className="pg2-subhead">Login history</div>
        <p className="pg2-note">Failed in 24h: <span className="pg2-strong">{data.failed24h}</span></p>
        <div className="adm-tablewrap adm-scroll">
          <table className="pg2-table">
            <thead><tr><th>Time</th><th>Email</th><th>Result</th><th>IP</th></tr></thead>
            <tbody>
              {(data.attempts || []).length === 0 && <EmptyRow colSpan={4}>No logins recorded yet</EmptyRow>}
              {(data.attempts || []).map((a: any, i: number) => (
                <tr key={i}>
                  <td>{fmtDate(a.created_at)}</td>
                  <td>{a.email}</td>
                  <td><span className={`txp-status ${a.success ? "ok" : "bad"}`}><span className="dot" />{a.success ? "Success" : "Failed"}</span></td>
                  <td className="mono">{a.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <IpAccessControl isSuper={isSuper} notify={notify} fail={fail} />

      <BlockedSignupsCard />

      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><FileText size={15} /></span><h3>Activity log</h3></div>
        <div className="adm-toolbar">
          <input className="input adm-grow" placeholder="Filter by admin, action…" value={auditFilter} onChange={(e) => setAuditFilter(e.target.value)} />
          <button className="cfg-btn-ghost" onClick={exportAudit}><Download size={14} /> Export CSV</button>
        </div>
        <div className="adm-tablewrap adm-scroll">
          <table className="pg2-table">
            <thead><tr><th>Time</th><th>Admin</th><th>Action</th><th>Target</th></tr></thead>
            <tbody>
              {filteredAudit.length === 0 && <EmptyRow colSpan={4}>No activity recorded yet</EmptyRow>}
              {filteredAudit.map((r: any, i: number) => (
                <tr key={i}>
                  <td>{fmtDate(r.created_at)}</td>
                  <td>{r.actor_email}<div className="adm-cellsub">{ROLE_LABELS[r.actor_role] || r.actor_role}</div></td>
                  <td className="mono">{r.action}</td>
                  <td>{r.target || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {confirm && (
        <ConfirmModal
          title={confirm.title}
          text={confirm.text}
          confirmLabel={confirm.label}
          danger={confirm.danger}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => { const f = confirm.apply; setConfirm(null); f(); }}
        />
      )}
    </>
  );
}

/* ----------------------------------------------------------------- System */

const CURRENCY_OPTS = ["NGN", "USD", "GBP", "EUR"];
const TIMEZONE_OPTS = ["Africa/Lagos", "UTC", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Asia/Dubai", "Asia/Kolkata"];

export function SettingsSection({ notify, fail }: SectionProps) {
  const [platform, setPlatform] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [busyCard, setBusyCard] = useState<string | null>(null);
  const [confirmMaint, setConfirmMaint] = useState(false);

  useEffect(() => {
    api("/api/admin/settings").then((d) => setPlatform(d.platform)).catch(fail);
    (async () => {
      const sb = supabaseBrowser();
      const hdrs: Record<string, string> = {};
      if (sb) {
        const { data } = await sb.auth.getSession();
        if (data.session?.access_token) hdrs.Authorization = `Bearer ${data.session.access_token}`;
      }
      fetch("/api/health", { headers: hdrs }).then((r) => r.json()).then(setHealth).catch(() => {});
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveCard(card: string, value?: any) {
    setBusyCard(card);
    try {
      const r = await saveSettings("platform", value || platform);
      setPlatform(r.value);
      notify("Saved");
    } catch (e) {
      fail(e);
    } finally {
      setBusyCard(null);
      setConfirmMaint(false);
    }
  }

  function setP(fn: (d: any) => void) {
    setPlatform((prev: any) => {
      const n = clone(prev);
      fn(n);
      return n;
    });
  }

  if (!platform) return <div className="adm-card cfg-card"><LoadingBlock label="Loading settings…" /></div>;

  const numField = (label: string, get: () => number, set: (v: number) => void, hint?: string) => (
    <div className="adm-field" key={label}>
      <label>{label}</label>
      <input className="input" type="number" min={0} value={get()} onChange={(e) => set(Number(e.target.value) || 0)} />
      {hint && <div className="adm-cellsub" style={{ marginTop: 4 }}>{hint}</div>}
    </div>
  );

  const apiRows: [string, boolean | undefined][] = [
    ["Paystack", health?.paystackLive],
    ["VTpass", health?.vtpassLive],
    ["MZ Telecoms", health?.mzConfigured],
    ["PalmPay", health?.palmpayConfigured],
    ["Supabase", health?.supabaseConfigured],
  ];

  async function exportAudit() {
    try {
      const d = await api("/api/admin/security");
      const head = "time,admin,role,action,target";
      const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const lines = (d.audit || []).map((r: any) => [r.created_at, r.actor_email, r.actor_role, r.action, r.target].map(esc).join(","));
      downloadBlob(new Blob([[head, ...lines].join("\r\n")], { type: "text/csv" }), "1plug-audit-log.csv");
      notify("Audit log downloaded");
    } catch (e) {
      fail(e);
    }
  }

  async function exportTx() {
    try {
      await downloadAuthed("/api/admin/transactions/export", "1plug-transactions.csv");
      notify("Transactions downloaded");
    } catch (e) {
      fail(e);
    }
  }

  const notifRows: [string, string][] = [
    ["mzLow", "MZ low balance"], ["stuck", "Stuck transactions"], ["kyc", "KYC reviews"],
    ["tickets", "Support tickets"], ["topups", "Top-up results"],
  ];


  return (
    <>
      <div className="cfg-head">
        <div className="cfg-titlebox">
          <span className="cfg-titleico"><Settings2 size={17} /></span>
          <h2 className="cfg-title">System Settings</h2>
        </div>
      </div>

            <div className="tx-statgrid">
        {[
          {
            bg: "#e9f8ef", icoBg: "#12b76a", ico: <Globe size={19} />, wm: <Globe size={58} />, wmColor: "#067647",
            value: platform.siteName || "—", label: "Site", note: `${platform.currency} · ${platform.timezone}`,
          },
          {
            bg: "#fff3e0", icoBg: "#f79009", ico: <AlertTriangle size={19} />, wm: <AlertTriangle size={58} />, wmColor: "#b54708",
            value: platform.maintenanceMode ? "On" : "Off", label: "Maintenance Mode",
            note: platform.maintenanceMode ? "purchases & funding blocked" : "fully operational",
          },
          {
            bg: "#e3f6f0", icoBg: "#067647", ico: <Wallet size={19} />, wm: <Wallet size={58} />, wmColor: "#067647",
            value: formatNgn(Number(platform.minPurchaseNgn || 0)), label: "Min Purchase", note: "hard minimum ₦50 applies",
          },
          {
            bg: "#e6f6ee", icoBg: "#12b76a", ico: <Server size={19} />, wm: <Server size={58} />, wmColor: "#067647",
            value: health ? `${apiRows.filter(([, ok]) => ok).length}/${apiRows.length}` : "—", label: "Services Configured", note: "integrations connected",
          },
        ].map((c) => (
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

      <div className="pg2-setgrid">
      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><Globe size={15} /></span><h3>General</h3></div>
        <div className="adm-field">
          <label>Site name</label>
          <input className="input" value={platform.siteName} onChange={(e) => setP((d) => { d.siteName = e.target.value; })} />
        </div>
        <div className="adm-two">
          <div className="adm-field">
            <label>Currency</label>
            <select className="input" value={platform.currency} onChange={(e) => setP((d) => { d.currency = e.target.value; })}>
              {CURRENCY_OPTS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="adm-field">
            <label>Timezone</label>
            <select className="input" value={platform.timezone} onChange={(e) => setP((d) => { d.timezone = e.target.value; })}>
              {TIMEZONE_OPTS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div className="pg2-svcrow">
          <div className="grow">
            <span className="pg2-rowlabel">Maintenance mode</span>
            <div className="pg2-rowsub">Login &amp; history stay open.</div>
          </div>
          <Pill tone={platform.maintenanceMode ? "warn" : "ok"}>{platform.maintenanceMode ? "On" : "Off"}</Pill>
          <Toggle
            checked={platform.maintenanceMode}
            onChange={(v) => {
              if (v) { setP((d) => { d.maintenanceMode = true; }); setConfirmMaint(true); }
              else setP((d) => { d.maintenanceMode = false; });
            }}
          />
        </div>
        {platform.maintenanceMode && (
          <div className="adm-field" style={{ marginTop: 10 }}>
            <label>Maintenance message</label>
            <input className="input" value={platform.maintenanceMessage} onChange={(e) => setP((d) => { d.maintenanceMessage = e.target.value; })} />
          </div>
        )}
        <div className="pg2-cardfoot">
          <button className="cfg-btn" onClick={() => saveCard("general")} disabled={busyCard !== null}>
            {busyCard === "general" ? "Saving…" : "Save general"}
          </button>
        </div>
      </div>

      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><Gauge size={15} /></span><h3>Limits</h3></div>
        <div className="adm-two">
          {numField("Min funding (₦)", () => platform.minFundingNgn, (v) => setP((d) => { d.minFundingNgn = v; }), "Paystack minimum of ₦100 still applies")}
          {numField("Max funding (₦)", () => platform.maxFundingNgn, (v) => setP((d) => { d.maxFundingNgn = v; }), "0 = no limit")}
          {numField("Min purchase (₦)", () => platform.minPurchaseNgn, (v) => setP((d) => { d.minPurchaseNgn = v; }), "Hard minimum ₦50")}
          {numField("Max purchase (₦)", () => platform.maxPurchaseNgn, (v) => setP((d) => { d.maxPurchaseNgn = v; }), "0 = server env default")}
        </div>
        <div className="pg2-cardfoot">
          <button className="cfg-btn" onClick={() => saveCard("limits")} disabled={busyCard !== null}>
            {busyCard === "limits" ? "Saving…" : "Save limits"}
          </button>
        </div>
      </div>

      </div>
      <div className="pg2-setgrid">
      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><Zap size={15} /></span><h3>Automation &amp; notifications</h3></div>
        <div className="pg2-svcrow">
          <span className="pg2-ico"><RefreshCw size={15} /></span>
          <div className="grow"><span className="pg2-rowlabel">Auto-recheck pending transactions</span></div>
          <Toggle small checked={platform.autoRecheck} onChange={(v) => setP((d) => { d.autoRecheck = v; })} />
        </div>
        {notifRows.map(([k, label]) => (
          <div className="pg2-svcrow" key={k}>
            <span className="pg2-ico"><Bell size={15} /></span>
            <div className="grow"><span className="pg2-rowlabel">{label} alerts</span></div>
            <Toggle small checked={platform.notifications?.[k] !== false} onChange={(v) => setP((d) => { d.notifications[k] = v; })} />
          </div>
        ))}
        <div className="pg2-cardfoot">
          <button className="cfg-btn" onClick={() => saveCard("automation")} disabled={busyCard !== null}>
            {busyCard === "automation" ? "Saving…" : "Save automation"}
          </button>
        </div>
      </div>

      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><Server size={15} /></span><h3>API configuration</h3></div>
        {apiRows.map(([name, ok]) => (
          <div className="pg2-kvrow" key={name}>
            <span className="pg2-apirow"><span className={`pg2-sdot ${ok === undefined ? "mut" : ok ? "ok" : "bad"}`} />{name}</span>
            <span className={`txp-status ${ok === undefined ? "mut" : ok ? "ok" : "bad"}`}><span className="dot" />{ok === undefined ? "…" : ok ? "Configured" : "Not configured"}</span>
          </div>
        ))}
        {health?.mzConfigured && (
          <div className="pg2-kvrow">
            <span>MZ balance</span>
            <span className={`txp-status ${health.mzLowBalance ? "warn" : "ok"}`}><span className="dot" />{health.mzLowBalance ? "Low" : "OK"}</span>
          </div>
        )}
      </div>

      </div>

      <div className="pg2-card">
        <div className="pg2-chead"><span className="pg2-ico"><Download size={15} /></span><h3>Backup &amp; recovery</h3></div>
        <div className="pg2-cardfoot">
          <button className="cfg-btn-ghost" onClick={exportTx}><Download size={14} /> Transactions CSV</button>
          <button className="cfg-btn-ghost" onClick={exportAudit}><Download size={14} /> Audit log CSV</button>
        </div>
      </div>

      {confirmMaint && (
        <ConfirmModal
          title="Turn on maintenance mode?"
          text="Customers cannot buy or fund their wallets until you turn this off. Login and history stay available."
          confirmLabel="Turn on & save"
          busy={busyCard === "general"}
          onCancel={() => { setConfirmMaint(false); setP((d) => { d.maintenanceMode = false; }); }}
          onConfirm={() => saveCard("general")}
        />
      )}
    </>
  );
}
