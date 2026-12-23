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
          <input className="input adm-grow" placeholder="Search by email, name, phone or user ID…" value={q} onChange={(e) => setQ(e.target.value)} />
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
                    <td>{u.email}</td>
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
      <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>Manual credit/debit still happens from User Management → a user&apos;s profile, so every adjustment stays tied to that user&apos;s history with your admin email.</p>
    </>
  );
}

/* ------------------------------------------------------------- services */

const SERVICE_DEFS = [
  { id: "airtime", label: "Airtime", icon: <Smartphone size={18} />, route: "MZ Telecoms → VTpass fallback", blurb: "All networks · ₦50 minimum" },
  { id: "data", label: "Data", icon: <Database size={18} />, route: "MZ matched plan → VTpass fallback", blurb: "SME & direct bundles, dynamic price matching" },
  { id: "cable", label: "Cable TV", icon: <Tv size={18} />, route: "MZ matched plan → VTpass fallback", blurb: "DStv · GOtv · StarTimes" },
  { id: "electricity", label: "Electricity", icon: <Lightbulb size={18} />, route: "MZ (9 discos) → VTpass fallback", blurb: "Prepaid & postpaid meter vending" },
  { id: "exam", label: "Exam Pins", icon: <GraduationCap size={18} />, route: "VTpass only", blurb: "WAEC · NECO · JAMB · NABTEB" },
  { id: "id_slip", label: "NIN Slip / ID Verify", icon: <FileText size={18} />, route: "MZ Telecoms only", blurb: "NIN slip types information → premium" },
];

export function ServicesSection({ fail }: SectionProps) {
  const [providers, setProviders] = useState<any>(null);
  const [reports, setReports] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [p, r] = await Promise.all([api("/api/admin/providers"), api("/api/admin/reports?days=7")]);
        setProviders(p.providers);
        setReports(r);
      } catch (e) {
        fail(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [fail]);

  if (loading) return <LoadingBlock label="Loading VTU services…" />;
  const catMap = new Map<string, any>((reports?.byCategory || []).map((c: any) => [c.category, c]));
  const mzOk = !!providers?.mzConfigured;
  const vtOk = !!providers?.vtpassLive;

  return (
    <>
      <div className="adm-grid">
        <Kpi icon={<Server size={16} />} label="MZ Telecoms" value={mzOk ? "Live" : "Not configured"} sub={providers?.mzBalanceNgn == null ? "float unavailable" : `float ${formatNgn(providers.mzBalanceNgn)}`} tone={mzOk ? undefined : "bad"} />
        <Kpi icon={<Zap size={16} />} label="VTpass fallback" value={vtOk ? "Live" : "Not configured"} sub={vtOk ? "sandbox or live keys per env" : "set VTPASS keys"} tone={vtOk ? undefined : "bad"} />
        <Kpi icon={<Activity size={16} />} label="Purchases · last 7 days" value={reports ? reports.totals.purchaseCount.toLocaleString() : "—"} sub={reports ? `${formatNgn(reports.totals.purchaseVolumeNgn)} completed volume` : undefined} />
        <Kpi icon={<RefreshCw size={16} />} label="MZ auto top-up" value={providers?.mzAutoTopup ? "ON" : "OFF"} sub={`per-purchase replenishment · min batch ${formatNgn(providers?.mzTopupMinNgn || 0)}`} tone={providers?.mzAutoTopup ? undefined : "warn"} />
      </div>

      <div className="adm-service-grid">
        {SERVICE_DEFS.map((svc) => {
          const cat = catMap.get(svc.id);
          const healthy = svc.id === "exam" ? vtOk : svc.id === "id_slip" ? mzOk : mzOk || vtOk;
          return (
            <div className="adm-card adm-service" key={svc.id}>
              <div className="adm-kpi-top">
                <span className="adm-kpi-ico lg">{svc.icon}</span>
                <div>
                  <div className="adm-service-name">{svc.label}</div>
                  <div className="muted" style={{ fontSize: 11 }}>{svc.blurb}</div>
                </div>
              </div>
              <dl className="adm-kv" style={{ marginTop: 12 }}>
                <dt>Routing</dt>
                <dd>{svc.route}</dd>
                <dt>Status</dt>
                <dd>{healthy ? <Pill tone="ok">available</Pill> : <Pill tone="bad">provider down</Pill>}</dd>
                <dt>Last 7 days</dt>
                <dd>{cat ? `${cat.count} txs · ${formatNgn(cat.volumeNgn)}` : "no completed sales"}</dd>
              </dl>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* --------------------------------------------------------------- pricing */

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
            <dd>Server resolves the sell price per purchase — MZ&apos;s exact charge when MZ vends, otherwise the matched VTpass plan price, plus the markup above. Customers can&apos;t set their own price.</dd>
            <dt>Exam pins</dt>
            <dd>VTpass catalogue prices (with the fixed sell-price overrides in code), never below VTpass cost.</dd>
            <dt>MZ replenishment</dt>
            <dd>After each completed MZ purchase, MZ&apos;s exact charge is queued and transferred Paystack → MZ. Minimum batch: <b>{formatNgn(p.mzTopupMinNgn || 0)}</b> (0 = immediately after each purchase). Low-float alert below <b>{formatNgn(p.mzLowBalanceThresholdNgn)}</b>.</dd>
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
          <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>Defaults live in code; override any slip with <code>MZ_NIN_SLIP_SELL_&lt;TYPE&gt;_NGN</code> in the server env (takes effect on next deployment).</p>
        </div>
      </div>
    </>
  );
}

/* -------------------------------------------------------------- gateways */

export function GatewaysSection({ fail, go }: SectionProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        setData(await api("/api/admin/gateways"));
      } catch (e) {
        fail(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [fail]);

  if (loading || !data) return <LoadingBlock label="Loading payment gateways…" />;
  const ps = data.paystack;
  const pp = data.palmpay;

  return (
    <>
      <div className="adm-two">
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <div className="adm-kpi-top">
            <img src="/logos/paystack.png" alt="Paystack" style={{ width: 40, height: 40, objectFit: "contain" }} />
            <div>
              <div className="adm-service-name">Paystack</div>
              <div className="muted" style={{ fontSize: 11 }}>Card &amp; bank-transfer wallet funding</div>
            </div>
            <span style={{ marginLeft: "auto" }}>{ps.live ? <Pill tone="ok">live</Pill> : <Pill tone="bad">not configured</Pill>}</span>
          </div>
          <dl className="adm-kv" style={{ marginTop: 12 }}>
            <dt>Settled balance</dt>
            <dd><b>{ps.balanceNgn == null ? "—" : formatNgn(Number(ps.balanceNgn))}</b></dd>
            <dt>Minimum funding</dt>
            <dd>₦100 · credited instantly on verified payment</dd>
            <dt>Also used for</dt>
            <dd>MZ Telecoms float replenishment (Paystack → MZ transfers)</dd>
          </dl>
        </div>

        <div className="adm-card" style={{ marginBottom: 0 }}>
          <div className="adm-kpi-top">
            <span className="adm-kpi-ico lg"><Landmark size={18} /></span>
            <div>
              <div className="adm-service-name">PalmPay</div>
              <div className="muted" style={{ fontSize: 11 }}>Dedicated virtual account per user ({pp.env})</div>
            </div>
            <span style={{ marginLeft: "auto" }}>{pp.configured ? <Pill tone="ok">live</Pill> : <Pill tone="warn">not activated</Pill>}</span>
          </div>
          <dl className="adm-kv" style={{ marginTop: 12 }}>
            <dt>Webhook</dt>
            <dd>{pp.webhookConfigured ? <Pill tone="ok">verify keys set</Pill> : <Pill tone="mut">pending PalmPay keys</Pill>}</dd>
            <dt>Virtual accounts</dt>
            <dd><b>{pp.accountsTotal}</b> issued</dd>
            <dt>Credited via PalmPay</dt>
            <dd>{pp.creditsCount} transfers · {formatNgn(Number(pp.creditsTotalNgn || 0))}</dd>
          </dl>
        </div>
      </div>

      <div className="adm-card" style={{ marginTop: 18 }}>
        <h2>Recent PalmPay accounts</h2>
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead><tr><th>User</th><th>Account number</th><th>Account name</th><th>Status</th><th>Created</th></tr></thead>
            <tbody>
              {(pp.recentAccounts || []).map((a: any) => (
                <tr key={a.user_id}>
                  <td>{a.email || a.user_id.slice(0, 8) + "…"}</td>
                  <td style={{ fontFamily: "monospace", fontSize: 12 }}>{a.virtual_account_no || "—"}</td>
                  <td>{a.virtual_account_name || "—"}</td>
                  <td>{statusPill(a.status)}</td>
                  <td>{fmtDate(a.created_at)}</td>
                </tr>
              ))}
              {(pp.recentAccounts || []).length === 0 && <EmptyRow colSpan={5}>No PalmPay accounts yet — they appear here once users create theirs after PalmPay activation.</EmptyRow>}
            </tbody>
          </table>
        </div>
        <div className="adm-actions" style={{ marginTop: 12 }}>
          <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("providers")}><Server size={14} /> API Providers &amp; top-up queue</button>
          <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("wallets")}><Wallet size={14} /> Wallet Management</button>
        </div>
      </div>
    </>
  );
}

/* -------------------------------------------------------------- resellers */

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
        <Kpi icon={<Users size={16} />} label="How reselling works" value={<span style={{ fontSize: 13 }}>Profile → Developer API keys</span>} sub="users create keys in their own profile; you can revoke via their key list" />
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
              {(data.resellers || []).length === 0 && <EmptyRow colSpan={7}>No API resellers yet. When a user creates a developer key in their profile, they’ll appear here.</EmptyRow>}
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
    alerts.push({ tone: "bad", title: "MZ float is low", body: `MZ Telecoms balance is below ${formatNgn(p.mzLowBalanceThresholdNgn)} — purchases may fall back to VTpass or fail.`, action: "Open API Providers", tab: "providers" });
  if (s.stuckPending > 0)
    alerts.push({ tone: "bad", title: `${s.stuckPending} stuck transaction(s)`, body: "Purchases pending over 10 minutes need a recheck or refund.", action: "Review transactions", tab: "transactions" });
  if (counts.kycPending > 0)
    alerts.push({ tone: "warn", title: `${counts.kycPending} KYC application(s) waiting`, body: "Users are waiting on identity verification — PalmPay accounts also depend on verified KYC.", action: "Review KYC queue", tab: "users", opts: { kyc: true } });
  if (counts.ticketsOpen > 0)
    alerts.push({ tone: "warn", title: `${counts.ticketsOpen} open support ticket(s)`, body: "Customers are waiting for a reply.", action: "Open support inbox", tab: "support" });
  if (s.mzTopupPendingCount > 0)
    alerts.push({ tone: "warn", title: `${s.mzTopupPendingCount} MZ top-up(s) queued`, body: `${formatNgn(s.mzTopupPendingAmountNgn)} waiting to move from Paystack to MZ.`, action: "Process top-ups", tab: "providers" });
  if (!p.paystackLive)
    alerts.push({ tone: "bad", title: "Paystack is not configured", body: "Wallet funding and MZ top-ups need PAYSTACK_SECRET_KEY on the server.", action: "See Payment Gateways", tab: "gateways" });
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
            <div><b>Everything looks healthy</b><div className="muted" style={{ fontSize: 11 }}>No low balances, stuck transactions or waiting queues right now.</div></div>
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
        <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>These are the latest manual wallet credits/debits made from this panel — the audit trail lives in each user&apos;s history.</p>
      </div>
    </>
  );
}

/* --------------------------------------------------------------- website */

export function WebsiteSection({ fail }: SectionProps) {
  const [health, setHealth] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/health");
        setHealth(await res.json().catch(() => ({})));
      } catch (e) {
        fail(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [fail]);

  if (loading) return <LoadingBlock label="Loading website status…" />;
  const whatsapp = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "";
  const community = process.env.NEXT_PUBLIC_SUPPORT_COMMUNITY_URL || "";

  const pages = [
    { href: "/", label: "Homepage" },
    { href: "/login", label: "Customer login" },
    { href: "/register", label: "Register" },
    { href: "/dashboard", label: "User dashboard" },
    { href: "/faq", label: "FAQ" },
    { href: "/privacy", label: "Privacy policy" },
    { href: "/terms", label: "Terms of service" },
  ];

  return (
    <>
      <div className="adm-two">
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Live service flags</h2>
          {health ? (
            <dl className="adm-kv">
              <dt>Site</dt><dd>{health.site || "1PLUG"}</dd>
              <dt>Supabase</dt><dd>{health.supabaseConfigured ? <Pill tone="ok">configured</Pill> : <Pill tone="bad">not configured</Pill>}</dd>
              <dt>MZ Telecoms</dt><dd>{health.mzConfigured ? <Pill tone="ok">live</Pill> : <Pill tone="mut">not configured</Pill>}{health.mzLowBalance ? <> <Pill tone="bad">float low</Pill></> : null}</dd>
              <dt>VTpass</dt><dd>{health.vtpassLive ? <Pill tone="ok">live</Pill> : <Pill tone="mut">not configured</Pill>}</dd>
              <dt>Paystack</dt><dd>{health.paystackLive ? <Pill tone="ok">live</Pill> : <Pill tone="bad">not configured</Pill>}</dd>
              <dt>PalmPay</dt><dd>{health.palmpayConfigured ? <Pill tone="ok">live</Pill> : <Pill tone="warn">not activated</Pill>}</dd>
              <dt>Price markup</dt><dd>{health.markupPercent ?? 0}%</dd>
            </dl>
          ) : (
            <div className="adm-empty">Health endpoint didn’t respond</div>
          )}
          <div className="adm-row" style={{ marginTop: 12 }}>
            <a className="btn ghost adm-btn-sm" href="/" target="_blank" rel="noreferrer"><Globe size={14} /> View live site <ExternalLink size={12} /></a>
          </div>
        </div>

        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Public pages</h2>
          <div className="adm-linkgrid">
            {pages.map((pg) => (
              <a key={pg.href} className="adm-linktile" href={pg.href} target="_blank" rel="noreferrer">
                {pg.label} <ExternalLink size={12} />
              </a>
            ))}
          </div>
          <h3>Support channels (Profile page)</h3>
          <dl className="adm-kv">
            <dt><Phone size={13} style={{ verticalAlign: -2 }} /> WhatsApp</dt>
            <dd>{whatsapp ? whatsapp : <span className="muted">Not set — profile shows “Not set up yet”</span>}</dd>
            <dt>Community</dt>
            <dd>{community ? <a href={community} target="_blank" rel="noreferrer" style={{ color: "var(--green-700)" }}>{community}</a> : <span className="muted">Not set</span>}</dd>
          </dl>
        </div>
      </div>

      <div className="adm-card" style={{ marginTop: 18 }}>
        <h2>Brand assets</h2>
        <div className="adm-brandrow">
          <div className="adm-brandtile"><img src="/branding/logo-green.png" alt="1PLUG logo (green on light)" /><span>Logo — light surfaces</span></div>
          <div className="adm-brandtile dark"><img src="/branding/logo-white.png" alt="1PLUG logo (white on dark)" /><span>Logo — dark surfaces</span></div>
          <div className="adm-brandtile"><img src="/logos/paystack.png" alt="Paystack logo" style={{ height: 34 }} /><span>Paystack logo (transparent)</span></div>
        </div>
        <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>Support numbers and community links are build-time public env vars — update them in Vercel env settings, then redeploy.</p>
      </div>
    </>
  );
}

/* --------------------------------------------------------------- security */

const ENV_LABELS: Record<string, string> = {
  ADMIN_EMAILS: "Admin allowlist (ADMIN_EMAILS)",
  SUPABASE_SERVICE_ROLE_KEY: "Supabase service role",
  PAYSTACK_SECRET_KEY: "Paystack secret key",
  PALMPAY_APP_ID: "PalmPay App ID",
  PALMPAY_PRIVATE_KEY: "PalmPay private key",
  PALMPAY_PUBLIC_KEY: "PalmPay platform public key",
  MZ_API_KEY: "MZ Telecoms API key",
  VTPASS_API_KEY: "VTpass keys",
  CRON_SECRET: "Cron secret",
};

export function SecuritySection({ fail, go }: SectionProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        setData(await api("/api/admin/security"));
      } catch (e) {
        fail(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [fail]);

  if (loading || !data) return <LoadingBlock label="Loading security…" />;
  const counts = data.counts || {};

  return (
    <>
      <div className="adm-grid">
        <Kpi icon={<ShieldCheck size={16} />} label="Pending KYC reviews" value={counts.kycPending ?? 0} sub="identity queue" />
        <Kpi icon={<Ban size={16} />} label="Admin accounts" value={(data.admins || []).length} sub="allowlisted by email" />
        <Kpi icon={<KeyRound size={16} />} label="Active API keys" value={counts.activeApiKeys ?? 0} sub="across all resellers" />
        <Kpi icon={<Landmark size={16} />} label="PalmPay accounts" value={counts.palmpayAccounts ?? 0} sub="dedicated numbers issued" />
      </div>

      <div className="adm-two">
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Who can administer 1PLUG</h2>
          <p className="muted" style={{ fontSize: 11, marginBottom: 10 }}>
            Access is enforced on the <b>server</b> for every admin API by the email allowlist. Signed in now: <b>{data.currentAdmin}</b>
          </p>
          <div className="adm-adminlist">
            {(data.admins || []).map((email: string) => (
              <div className="adm-adminrow" key={email}>
                <span className="adm-avatar">{(email[0] || "?").toUpperCase()}</span>
                <span>{email}</span>
                {email === data.currentAdmin ? <Pill tone="ok">you</Pill> : null}
              </div>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>Add or remove admins by editing <code>ADMIN_EMAILS</code> (comma-separated) in the server env — this page shows who is allowed, it can’t change the list from the browser.</p>
          <div className="adm-actions" style={{ marginTop: 10 }}>
            <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("users", { kyc: true })}><ShieldCheck size={14} /> Review KYC queue</button>
            <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("resellers")}><KeyRound size={14} /> API keys</button>
          </div>
        </div>

        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Server secrets checklist</h2>
          <div className="adm-checklist">
            {Object.entries(ENV_LABELS).map(([name, label]) => (
              <div className="adm-checkrow" key={name}>
                <span>{label}</span>
                {data.env?.[name] ? <Pill tone="ok">set</Pill> : <Pill tone="bad">missing</Pill>}
              </div>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>Values are never shown here — only whether each secret exists on the server. Set missing ones in Vercel environment variables, then redeploy.</p>
        </div>
      </div>
    </>
  );
}

/* --------------------------------------------------------------- settings */

export function SettingsSection({ notify, fail, go }: SectionProps) {
  const [providers, setProviders] = useState<any>(null);
  const [security, setSecurity] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, s] = await Promise.all([api("/api/admin/providers"), api("/api/admin/security")]);
      setProviders(p.providers);
      setSecurity(s);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }, [fail]);

  useEffect(() => { load(); }, [load]);

  async function run(action: "topups" | "recheck") {
    setBusy(action);
    try {
      if (action === "topups") {
        const r = await api("/api/admin/providers", { method: "POST", body: JSON.stringify({ action: "process_topups" }) });
        notify(r.run?.error ? `Top-up run: ${r.run.error}` : `Transferred ${formatNgn(r.run?.transferredAmount || 0)} to MZ (${r.run?.transferredCount || 0} transfers)`);
      } else {
        const r = await api("/api/admin/transactions", { method: "POST", body: JSON.stringify({ action: "recheck_all" }) });
        notify(`Recheck done: ${r.stats.checked} checked, ${r.stats.completed} completed, ${r.stats.failed} refunded`);
      }
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  if (loading || !providers) return <LoadingBlock label="Loading system settings…" />;

  return (
    <>
      <div className="adm-two">
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Live configuration (server env)</h2>
          <dl className="adm-kv">
            <dt>Price markup</dt><dd><b>{providers.markupPercent}%</b> · PRICE_MARKUP_PERCENT</dd>
            <dt>MZ auto top-up</dt><dd>{providers.mzAutoTopup ? <Pill tone="ok">ON</Pill> : <Pill tone="warn">OFF</Pill>} <span className="muted">· batch from {formatNgn(providers.mzTopupMinNgn || 0)}</span></dd>
            <dt>MZ low-float alert</dt><dd>below {formatNgn(providers.mzLowBalanceThresholdNgn)}</dd>
            <dt>Paystack</dt><dd>{providers.paystackLive ? <Pill tone="ok">live</Pill> : <Pill tone="bad">not configured</Pill>}</dd>
            <dt>VTpass</dt><dd>{providers.vtpassLive ? <Pill tone="ok">live</Pill> : <Pill tone="bad">not configured</Pill>}</dd>
            <dt>MZ Telecoms</dt><dd>{providers.mzConfigured ? <Pill tone="ok">live</Pill> : <Pill tone="mut">not configured</Pill>}</dd>
            <dt>Cron secret</dt><dd>{security?.env?.CRON_SECRET ? <Pill tone="ok">set</Pill> : <Pill tone="warn">missing</Pill>}</dd>
          </dl>
          <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>These values come from the deployment’s environment variables. To change them, update the env in Vercel and redeploy — nothing here writes secrets from the browser.</p>
          <div className="adm-actions" style={{ marginTop: 10 }}>
            <a className="btn ghost adm-btn-sm" href="https://vercel.com/mides-projects-1f24f98f/1plug/settings/environment-variables" target="_blank" rel="noreferrer"><Settings size={14} /> Vercel env settings <ExternalLink size={12} /></a>
            <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("security")}><ShieldCheck size={14} /> Security checklist</button>
          </div>
        </div>

        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Operations</h2>
          <p className="muted" style={{ fontSize: 11, marginBottom: 12 }}>Manual runs of the same jobs the cron performs automatically. Safe to run any time — both are idempotent.</p>
          <div className="adm-actions">
            <button type="button" className="btn adm-btn-sm" disabled={!!busy} onClick={() => run("topups")}>
              {busy === "topups" ? <Spinner size={14} /> : <RefreshCw size={14} />} Process MZ top-ups now
            </button>
            <button type="button" className="btn ghost adm-btn-sm" disabled={!!busy} onClick={() => run("recheck")}>
              {busy === "recheck" ? <Spinner size={14} /> : <RefreshCw size={14} />} Recheck stuck transactions
            </button>
            <button type="button" className="btn ghost adm-btn-sm" onClick={load}><RefreshCw size={14} /> Refresh</button>
          </div>
          <dl className="adm-kv" style={{ marginTop: 16 }}>
            <dt>Daily cron</dt>
            <dd>recheck + top-up backstop (Vercel cron, authenticated by CRON_SECRET)</dd>
            <dt>Per-purchase</dt>
            <dd>completed MZ purchases queue their exact charge for immediate Paystack → MZ transfer</dd>
          </dl>
        </div>
      </div>
    </>
  );
}
