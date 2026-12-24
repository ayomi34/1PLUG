"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Wallet, ArrowDownCircle, ArrowUpCircle, Search, Users, Zap, Smartphone, Database,
  Tv, Lightbulb, GraduationCap, FileText, Tag, Percent, Server, CreditCard, RefreshCw,
  Network, KeyRound, BarChart3, Bell, Globe, ShieldCheck, Settings, AlertTriangle,
  CheckCircle2, ExternalLink, Landmark, Phone, Eye, Coins, Activity, Clock3, Ban,
} from "lucide-react";
import { formatNgn } from "@/lib/site";
import { Spinner } from "@/components/Loading";
import { api, fmtDate, fmtDay, Pill, statusPill, LoadingBlock, Kpi, EmptyRow, type SectionProps } from "./shared";

/* ---------------------------------------------------------- wallet mgmt */

export function WalletsSection({ notify, fail, go }: SectionProps) {
  const [overview, setOverview] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [depositRows, setDepositRows] = useState<any[]>([]);
  const [adjRows, setAdjRows] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<any[] | null>(null);
  const [searching, setSearching] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, dep, adj] = await Promise.all([
        api("/api/admin/overview"),
        api("/api/admin/transactions?kind=deposit&page=1"),
        api("/api/admin/transactions?kind=admin_adjustment&page=1"),
      ]);
      setOverview(ov);
      setDepositRows(dep.transactions || []);
      setAdjRows(adj.transactions || []);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }, [fail]);

  useEffect(() => { load(); }, [load]);

  async function searchUsers(term: string) {
    setSearching(true);
    try {
      const r = await api(`/api/admin/users?q=${encodeURIComponent(term)}&page=1`);
      setFound(r.users || []);
    } catch (err) {
      fail(err);
    } finally {
      setSearching(false);
    }
  }

  if (loading || !overview) return <LoadingBlock label="Loading wallets…" />;
  const s = overview.stats;

  return (
    <>
      <div className="adm-grid">
        <Kpi icon={<Wallet size={16} />} label="Wallet liabilities" value={formatNgn(s.walletLiabilitiesNgn)} sub={`across ${s.userCount} wallets`} />
        <Kpi icon={<ArrowDownCircle size={16} />} label="Deposits today" value={formatNgn(s.depositVolumeTodayNgn)} sub="Paystack + PalmPay + admin credits" />
        <Kpi icon={<ArrowUpCircle size={16} />} label="Purchases today" value={formatNgn(s.purchaseVolumeTodayNgn)} sub={`${s.completedToday} completed today`} />
        <Kpi icon={<RefreshCw size={16} />} label="Refunds today" value={formatNgn(s.refundVolumeTodayNgn || 0)} sub="returned to user wallets" />
      </div>

      <div className="adm-card">
        <h2>Find a wallet &amp; adjust balance</h2>
        <form className="adm-row" onSubmit={(e) => { e.preventDefault(); searchUsers(q.trim()); }}>
          <input className="input adm-grow" placeholder="Search users…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="submit" className="btn adm-btn-sm" disabled={searching}>{searching ? <Spinner size={14} /> : <Search size={14} />} Search</button>
        </form>
        {found && (
          <div className="adm-tablewrap" style={{ marginTop: 12 }}>
            <table className="adm-table">
              <thead><tr><th>User</th><th>Email</th><th>Balance</th><th>KYC</th><th></th></tr></thead>
              <tbody>
                {found.map((u) => (
                  <tr key={u.id}>
                    <td><b>{u.fullName || "—"}</b></td>
                    <td>{u.email}{u.accountId && <div className="muted" style={{ fontSize: 11 }}>Account ID: {u.accountId}</div>}</td>
                    <td>{formatNgn(Number(u.balance || 0))}</td>
                    <td>{u.kycStatus ? statusPill(u.kycStatus) : <Pill tone="mut">none</Pill>}</td>
                    <td>
                      <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("users", { userId: u.id })}>
                        <Eye size={13} /> View &amp; adjust
                      </button>
                    </td>
                  </tr>
                ))}
                {found.length === 0 && <EmptyRow colSpan={5}>No wallets match that search</EmptyRow>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="adm-two">
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Recent deposits</h2>
          <div className="adm-tablewrap">
            <table className="adm-table adm-table-compact">
              <thead><tr><th>User</th><th>Amount</th><th>When</th></tr></thead>
              <tbody>
                {depositRows.slice(0, 8).map((t) => (
                  <tr key={t.reference}>
                    <td>{t.email || t.user_id.slice(0, 8) + "…"}<div className="muted" style={{ fontSize: 11 }}>{t.description || t.reference}</div></td>
                    <td>+{formatNgn(Number(t.amount))}</td>
                    <td>{fmtDate(t.created_at)}</td>
                  </tr>
                ))}
                {depositRows.length === 0 && <EmptyRow colSpan={3}>No deposits yet</EmptyRow>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Recent admin adjustments</h2>
          <div className="adm-tablewrap">
            <table className="adm-table adm-table-compact">
              <thead><tr><th>User</th><th>Amount</th><th>When</th></tr></thead>
              <tbody>
                {adjRows.slice(0, 8).map((t) => (
                  <tr key={t.reference}>
                    <td>{t.email || t.user_id.slice(0, 8) + "…"}<div className="muted" style={{ fontSize: 11 }}>{t.description || t.reference}</div></td>
                    <td>{formatNgn(Number(t.amount))}</td>
                    <td>{fmtDate(t.created_at)}</td>
                  </tr>
                ))}
                {adjRows.length === 0 && <EmptyRow colSpan={3}>No admin adjustments yet</EmptyRow>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>Adjust from User Management.</p>
    </>
  );
}

/* ------------------------------------------------------------- services */

const SERVICE_DEFS = [
  { id: "airtime", label: "Airtime", icon: <Smartphone size={18} />, route: "MZ Telecoms → VTpass fallback", blurb: "All networks · ₦50 minimum" },
  { id: "data", label: "Data", icon: <Database size={18} />, route: "MZ matched plan → VTpass fallback", blurb: "SME & direct bundles" },
  { id: "cable", label: "Cable TV", icon: <Tv size={18} />, route: "MZ matched plan → VTpass fallback", blurb: "DStv · GOtv · StarTimes" },
  { id: "electricity", label: "Electricity", icon: <Lightbulb size={18} />, route: "MZ (9 discos) → VTpass fallback", blurb: "Prepaid & postpaid" },
  { id: "exam", label: "Exam Pins", icon: <GraduationCap size={18} />, route: "VTpass only", blurb: "WAEC · NECO · JAMB · NABTEB" },
  { id: "id_slip", label: "NIN Slip / ID Verify", icon: <FileText size={18} />, route: "MZ Telecoms only", blurb: "NIN slip types information → premium" },
];

export function PricingSection({ fail }: SectionProps) {
  const [data, setData] = useState<any>(null);
  const [reports, setReports] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [p, r] = await Promise.all([api("/api/admin/providers"), api("/api/admin/reports?days=7")]);
        setData(p);
        setReports(r);
      } catch (e) {
        fail(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [fail]);

  if (loading || !data) return <LoadingBlock label="Loading pricing…" />;
  const p = data.providers;

  return (
    <>
      <div className="adm-grid">
        <Kpi icon={<Percent size={16} />} label="VTpass markup" value={`${p.markupPercent}%`} sub="env PRICE_MARKUP_PERCENT" />
        <Kpi icon={<Coins size={16} />} label="Purchase volume · 7d" value={reports ? formatNgn(reports.totals.purchaseVolumeNgn) : "—"} sub={reports ? `${reports.totals.purchaseCount} completed purchases` : undefined} />
        <Kpi icon={<Server size={16} />} label="MZ float" value={p.mzBalanceNgn == null ? "—" : formatNgn(p.mzBalanceNgn)} sub={p.mzLowBalance ? <Pill tone="bad">LOW</Pill> : <Pill tone="ok">healthy</Pill>} />
        <Kpi icon={<Settings size={16} />} label="MZ auto top-up" value={p.mzAutoTopup ? "ON" : "OFF"} sub={`min batch ${formatNgn(p.mzTopupMinNgn || 0)}`} />
      </div>

      <div className="adm-two">
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>How prices are set</h2>
          <dl className="adm-kv">
            <dt>Airtime / Data / Cable / Electricity</dt>
            <dd>Sell price set server-side per purchase.</dd>
            <dt>Exam pins</dt>
            <dd>VTpass catalogue prices.</dd>
            <dt>MZ replenishment</dt>
            <dd>Exact MZ charge queued per purchase · Min batch <b>{formatNgn(p.mzTopupMinNgn || 0)}</b> · Alert below <b>{formatNgn(p.mzLowBalanceThresholdNgn)}</b></dd>
            <dt>Cost recovery</dt>
            <dd>MZ Telecoms float: {p.mzBalanceNgn == null ? "—" : formatNgn(p.mzBalanceNgn)} · Paystack settled: {p.paystackBalanceNgn?.["NGN"] != null ? formatNgn(p.paystackBalanceNgn["NGN"]) : "—"}</dd>
          </dl>
        </div>
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>NIN slip sell prices</h2>
          <div className="adm-tablewrap">
            <table className="adm-table adm-table-compact">
              <thead><tr><th>Slip type</th><th>Sell price</th><th>Default</th></tr></thead>
              <tbody>
                {(data.slipPrices || []).map((s: any) => (
                  <tr key={s.value}>
                    <td>{s.label}</td>
                    <td><b>{formatNgn(Number(s.sellPriceNgn))}</b></td>
                    <td className="muted">{s.sellPriceNgn !== s.defaultPriceNgn ? `${formatNgn(Number(s.defaultPriceNgn))} (env override)` : "—"}</td>
                  </tr>
                ))}
                {(data.slipPrices || []).length === 0 && <EmptyRow colSpan={3}>No slip pricing configured</EmptyRow>}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>Override with <code>MZ_NIN_SLIP_SELL_&lt;TYPE&gt;_NGN</code> in server env.</p>
        </div>
      </div>
    </>
  );
}

/* -------------------------------------------------------------- gateways */

export function ResellersSection({ fail, go }: SectionProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        setData(await api("/api/admin/resellers"));
      } catch (e) {
        fail(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [fail]);

  if (loading || !data) return <LoadingBlock label="Loading resellers…" />;
  const t = data.totals;

  return (
    <>
      <div className="adm-grid">
        <Kpi icon={<Network size={16} />} label="API resellers" value={t.apiUsers} sub="users with developer keys" />
        <Kpi icon={<KeyRound size={16} />} label="Active API keys" value={t.activeKeys} sub={`${t.totalKeys} issued in total`} />
        <Kpi icon={<Coins size={16} />} label="Reseller purchases · 30d" value={formatNgn(Number(t.purchaseVolume30dNgn || 0))} sub="completed purchase volume" />
        <Kpi icon={<Users size={16} />} label="How reselling works" value={<span style={{ fontSize: 13 }}>Profile → Developer API keys</span>} sub="Created in Profile → API Keys" />
      </div>

      <div className="adm-card">
        <h2>Resellers &amp; agents (API key holders)</h2>
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead><tr><th>Reseller</th><th>Wallet</th><th>API keys</th><th>Scopes</th><th>Last used</th><th>Activity · 30d</th><th></th></tr></thead>
            <tbody>
              {(data.resellers || []).map((r: any) => (
                <tr key={r.userId}>
                  <td><b>{r.fullName || "—"}</b><div className="muted" style={{ fontSize: 11 }}>{r.email || r.userId}</div><div className="muted" style={{ fontSize: 11 }}>{r.phone || ""}</div></td>
                  <td>{formatNgn(Number(r.balanceNgn || 0))}</td>
                  <td>{r.activeKeys} active{r.totalKeys !== r.activeKeys ? ` / ${r.totalKeys}` : ""}</td>
                  <td>{(r.scopes || []).length ? (r.scopes as string[]).join(", ") : "—"}</td>
                  <td>{fmtDate(r.lastUsedAt)}</td>
                  <td>{r.txCount30d} txs<div className="muted" style={{ fontSize: 11 }}>{formatNgn(Number(r.purchaseVolume30dNgn || 0))} purchases</div></td>
                  <td><button type="button" className="btn ghost adm-btn-sm" onClick={() => go("users", { userId: r.userId })}><Eye size={13} /> View</button></td>
                </tr>
              ))}
              {(data.resellers || []).length === 0 && <EmptyRow colSpan={7}>No API resellers yet.</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/* --------------------------------------------------------------- reports */

export function ReportsSection({ fail }: SectionProps) {
  const [days, setDays] = useState(14);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api(`/api/admin/reports?days=${days}`));
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }, [days, fail]);

  useEffect(() => { load(); }, [load]);

  if (loading || !data) return <LoadingBlock label="Loading reports…" />;
  const daily = data.daily || [];
  const maxDaily = Math.max(1, ...daily.map((d: any) => Math.max(d.purchaseVolumeNgn, d.depositVolumeNgn, d.refundVolumeNgn)));
  const statusTotal = Math.max(1, (data.byStatus || []).reduce((s: number, x: any) => s + x.count, 0));
  const catMax = Math.max(1, ...(data.byCategory || []).map((c: any) => c.volumeNgn));

  return (
    <>
      <div className="adm-row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
        <div className="adm-row">
          {[7, 14, 30].map((d) => (
            <button key={d} type="button" className={`adm-chip${days === d ? " active" : ""}`} onClick={() => setDays(d)}>Last {d} days</button>
          ))}
        </div>
        <button type="button" className="btn ghost adm-btn-sm" onClick={load}><RefreshCw size={14} /> Refresh</button>
      </div>

      <div className="adm-grid">
        <Kpi icon={<CreditCard size={16} />} label={`Purchases · ${days}d`} value={formatNgn(Number(data.totals.purchaseVolumeNgn))} sub={`${data.totals.purchaseCount} completed`} />
        <Kpi icon={<ArrowDownCircle size={16} />} label={`Deposits · ${days}d`} value={formatNgn(Number(data.totals.depositVolumeNgn))} sub={`${data.totals.depositCount} credits`} />
        <Kpi icon={<RefreshCw size={16} />} label={`Refunds · ${days}d`} value={formatNgn(Number(data.totals.refundVolumeNgn))} sub={`${data.totals.refundCount} refunds`} />
        <Kpi icon={<Activity size={16} />} label={`All transactions · ${days}d`} value={data.totals.txCount.toLocaleString()} sub="every wallet ledger entry" />
      </div>

      <div className="adm-card">
        <div className="adm-row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Daily volume</h2>
          <div className="adm-legend">
            <span><i className="dot purchase" /> Purchases</span>
            <span><i className="dot deposit" /> Deposits</span>
            <span><i className="dot refund" /> Refunds</span>
          </div>
        </div>
        <div className="adm-chart">
          {daily.map((d: any) => (
            <div className="adm-chart-col" key={d.date} title={`${d.date} — purchases ${formatNgn(d.purchaseVolumeNgn)} · deposits ${formatNgn(d.depositVolumeNgn)} · refunds ${formatNgn(d.refundVolumeNgn)}`}>
              <div className="adm-chart-bars">
                <span className="adm-bar purchase" style={{ height: `${Math.max(d.purchaseVolumeNgn ? 3 : 0, (d.purchaseVolumeNgn / maxDaily) * 100)}%` }} />
                <span className="adm-bar deposit" style={{ height: `${Math.max(d.depositVolumeNgn ? 3 : 0, (d.depositVolumeNgn / maxDaily) * 100)}%` }} />
                <span className="adm-bar refund" style={{ height: `${Math.max(d.refundVolumeNgn ? 3 : 0, (d.refundVolumeNgn / maxDaily) * 100)}%` }} />
              </div>
              <span className="adm-chart-label">{fmtDay(d.date)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="adm-two">
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Transactions by status</h2>
          {(data.byStatus || []).map((s: any) => (
            <div className="adm-hbar-row" key={s.status}>
              <span className="adm-hbar-label">{s.status}</span>
              <span className="adm-hbar-track"><span className={`adm-hbar-fill ${s.status}`} style={{ width: `${(s.count / statusTotal) * 100}%` }} /></span>
              <span className="adm-hbar-value">{s.count} · {formatNgn(Number(s.volumeNgn))}</span>
            </div>
          ))}
          {(data.byStatus || []).length === 0 && <div className="adm-empty">No transactions in this period</div>}
        </div>
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Purchase volume by service</h2>
          {(data.byCategory || []).map((c: any) => (
            <div className="adm-hbar-row" key={c.category}>
              <span className="adm-hbar-label">{c.category}</span>
              <span className="adm-hbar-track"><span className="adm-hbar-fill category" style={{ width: `${(c.volumeNgn / catMax) * 100}%` }} /></span>
              <span className="adm-hbar-value">{formatNgn(Number(c.volumeNgn))} · {c.count}</span>
            </div>
          ))}
          {(data.byCategory || []).length === 0 && <div className="adm-empty">No completed purchases in this period</div>}
        </div>
      </div>

      <div className="adm-card" style={{ marginTop: 18 }}>
        <h2>Most active users</h2>
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead><tr><th>User</th><th>Ledger volume</th><th>Transactions</th></tr></thead>
            <tbody>
              {(data.topUsers || []).map((u: any) => (
                <tr key={u.userId}>
                  <td>{u.email || u.userId.slice(0, 8) + "…"}</td>
                  <td>{formatNgn(Number(u.volumeNgn))}</td>
                  <td>{u.count}</td>
                </tr>
              ))}
              {(data.topUsers || []).length === 0 && <EmptyRow colSpan={3}>No activity in this period</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------- notifications */

export function NotificationsSection({ fail, go }: SectionProps) {
  const [overview, setOverview] = useState<any>(null);
  const [security, setSecurity] = useState<any>(null);
  const [adjRows, setAdjRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [ov, sec, adj] = await Promise.all([
          api("/api/admin/overview"),
          api("/api/admin/security"),
          api("/api/admin/transactions?kind=admin_adjustment&page=1"),
        ]);
        setOverview(ov);
        setSecurity(sec);
        setAdjRows((adj.transactions || []).slice(0, 5));
      } catch (e) {
        fail(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [fail]);

  if (loading || !overview) return <LoadingBlock label="Checking alerts…" />;
  const s = overview.stats;
  const p = overview.providers;
  const counts = security?.counts || { kycPending: s.kycPending || 0, ticketsOpen: s.ticketsOpen || 0 };

  const alerts: { tone: "bad" | "warn" | "info"; title: string; body: string; action: string; tab: any; opts?: any }[] = [];
  if (p.mzLowBalance)
    alerts.push({ tone: "bad", title: "MZ float is low", body: `MZ Telecoms balance is below ${formatNgn(p.mzLowBalanceThresholdNgn)} — top up MZ.`, action: "Open API Providers", tab: "providers" });
  if (s.stuckPending > 0)
    alerts.push({ tone: "bad", title: `${s.stuckPending} stuck transaction(s)`, body: "Pending over 10 min.", action: "Review transactions", tab: "transactions" });
  if (counts.kycPending > 0)
    alerts.push({ tone: "warn", title: `${counts.kycPending} KYC application(s) waiting`, body: "Users waiting for verification.", action: "Review KYC queue", tab: "users", opts: { kyc: true } });
  if (counts.ticketsOpen > 0)
    alerts.push({ tone: "warn", title: `${counts.ticketsOpen} open support ticket(s)`, body: "Customers are waiting for a reply.", action: "Open support inbox", tab: "support" });
  if ((s.emailReceiptsFailed24h || 0) > 0)
    alerts.push({ tone: "bad", title: `${s.emailReceiptsFailed24h} deposit receipt email(s) failed (24h)`, body: "Users didn't get their deposit receipt. Check the Brevo SMTP status and resend from Admin → Email.", action: "Open Email", tab: "email" });
  if (s.mzTopupPendingCount > 0)
    alerts.push({ tone: "warn", title: `${s.mzTopupPendingCount} MZ top-up(s) queued`, body: `${formatNgn(s.mzTopupPendingAmountNgn)} waiting to move from Paystack to MZ.`, action: "Process top-ups", tab: "providers" });
  if (!p.paystackLive)
    alerts.push({ tone: "bad", title: "Paystack is not configured", body: "Set PAYSTACK_SECRET_KEY on the server.", action: "See Payment Gateways", tab: "gateways" });
  if (!p.vtpassLive)
    alerts.push({ tone: "warn", title: "VTpass is not live", body: "Fallback vending and exam pins need live VTpass keys.", action: "Open API Providers", tab: "providers" });

  return (
    <>
      <div className="adm-grid">
        <Kpi icon={<Bell size={16} />} label="Active alerts" value={alerts.length} sub={alerts.some((a) => a.tone === "bad") ? "attention needed" : "all clear"} tone={alerts.some((a) => a.tone === "bad") ? "bad" : alerts.length ? "warn" : undefined} />
        <Kpi icon={<ShieldCheck size={16} />} label="Pending KYC" value={counts.kycPending} sub="in the verification queue" />
        <Kpi icon={<Clock3 size={16} />} label="Stuck transactions" value={s.stuckPending} sub="pending over 10 minutes" tone={s.stuckPending > 0 ? "bad" : undefined} />
      </div>

      <div className="adm-card">
        <h2>System alerts</h2>
        {alerts.length === 0 ? (
          <div className="adm-alert ok">
            <CheckCircle2 size={18} />
            <div><b>Everything looks healthy</b><div className="muted" style={{ fontSize: 11 }}>No alerts right now.</div></div>
          </div>
        ) : (
          alerts.map((a, i) => (
            <div className={`adm-alert ${a.tone}`} key={i}>
              {a.tone === "info" ? <Bell size={18} /> : <AlertTriangle size={18} />}
              <div style={{ flex: 1 }}>
                <b>{a.title}</b>
                <div className="muted" style={{ fontSize: 11 }}>{a.body}</div>
              </div>
              <button type="button" className="btn ghost adm-btn-sm" onClick={() => go(a.tab, a.opts)}>{a.action}</button>
            </div>
          ))
        )}
      </div>

      <div className="adm-card">
        <h2>Recent wallet adjustments</h2>
        <div className="adm-tablewrap">
          <table className="adm-table adm-table-compact">
            <thead><tr><th>User</th><th>Adjustment</th><th>When</th></tr></thead>
            <tbody>
              {adjRows.map((t) => (
                <tr key={t.reference}>
                  <td>{t.email || t.user_id.slice(0, 8) + "…"}</td>
                  <td>{formatNgn(Number(t.amount))}<div className="muted" style={{ fontSize: 11 }}>{t.description || ""}</div></td>
                  <td>{fmtDate(t.created_at)}</td>
                </tr>
              ))}
              {adjRows.length === 0 && <EmptyRow colSpan={3}>No admin adjustments yet</EmptyRow>}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>Audit trail is in each user’s history.</p>
      </div>
    </>
  );
}

/* --------------------------------------------------------------- website */
