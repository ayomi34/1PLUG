"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  LayoutDashboard, Users, Receipt, Server, LifeBuoy, ShieldCheck,
  RefreshCw, Ban, Search, ChevronLeft, ChevronRight, Wallet, LogOut,
  Menu, Globe, Zap, Tag, CreditCard, Network, Settings, Mail,
  ArrowLeftRight, AlertTriangle, ArrowDownCircle, Landmark, X,
  Crown, CalendarRange, ArrowDownUp, TrendingDown, CircleCheck,
  PieChart, UserPlus, FileBarChart2, Check, Bell, Headphones, ScrollText,
  ArrowRight, ArrowUpRight, ChevronDown, TrendingUp, Activity, Layers,
  Eye, Pencil, EllipsisVertical, Download, Plus, UserCheck, BadgeCheck, ListFilter,
  Settings2, Play, Star, FileText, ChartColumn, Pause, Clock, Inbox,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase";
import { formatNgn } from "@/lib/site";
import { Spinner } from "@/components/Loading";
import ErrorPopup from "@/components/ErrorPopup";
import { api, authHeaders, fmtDate, Pill, statusPill, Kpi, LoadingBlock, type SectionId, type SectionProps } from "@/components/admin/shared";
import { PricingSection, ResellersSection } from "@/components/admin/extra-sections";
import {
  TransactionsSection, ServicesSection, GatewaysSection,
  WebsiteSection, SecuritySection, SettingsSection,
} from "@/components/admin/functional-sections";
import { EmailSection } from "@/components/admin/email-section";

/* ------------------------------------------------------------------ page */

const VALID_TABS: SectionId[] = [
  "dashboard", "users", "transactions", "services", "pricing", "providers",
  "gateways", "resellers", "support", "website", "security", "settings", "email",
];

const PAGE_META: Record<SectionId, { title: string; sub: string }> = {
  dashboard: { title: "Dashboard", sub: "" },
  users: { title: "User Management", sub: "" },
  transactions: { title: "Transactions", sub: "" },
  services: { title: "VTU Services", sub: "" },
  pricing: { title: "Pricing & Profit", sub: "" },
  providers: { title: "API Providers", sub: "" },
  gateways: { title: "Payment Gateways", sub: "" },
  resellers: { title: "Resellers & Agents", sub: "" },
  support: { title: "Customer Support", sub: "" },
  website: { title: "Website Management", sub: "" },
  security: { title: "Security & Admins", sub: "" },
  settings: { title: "System Settings", sub: "" },
  email: { title: "Email", sub: "" },
};

export default function AdminPage() {
  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [tab, setTab] = useState<SectionId>("dashboard");
  const [usersSub, setUsersSub] = useState<"list" | "kyc">("list");
  const [focusUserId, setFocusUserId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [badges, setBadges] = useState({ kycPending: 0, ticketsOpen: 0, stuckPending: 0, emailFailed24h: 0 });
  const [topSearch, setTopSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 4000);
  }, []);
  const fail = useCallback((e: any) => setError(e?.message || "Something failed. Please try again."), []);

  const go = useCallback((target: SectionId, opts?: { kyc?: boolean; userId?: string }) => {
    setTab(target);
    if (target === "users") setUsersSub(opts?.kyc ? "kyc" : "list");
    if (opts?.userId) setFocusUserId(opts.userId);
    setSidebarOpen(false);
  }, []);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      if (!sb) { setChecking(false); return; }
      const { data } = await sb.auth.getSession();
      if (!data.session) { window.location.href = "/admin/login"; return; }
      try {
        const me = await api("/api/admin/me");
        setAdminEmail(me.email || "");
        setAuthorized(!!me.isAdmin);
      } catch {
        setAuthorized(false);
      } finally {
        setChecking(false);
      }
    })();
  }, []);

  // Deep-link via hash (#transactions, …) + keep the URL in sync when navigating.
  useEffect(() => {
    const h = window.location.hash.replace(/^#/, "");
    if (h === "kyc") { setTab("users"); setUsersSub("kyc"); return; }
    if (VALID_TABS.includes(h as SectionId)) setTab(h as SectionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!checking && authorized) {
      try { window.history.replaceState(null, "", `#${tab}`); } catch { /* noop */ }
    }
  }, [tab, checking, authorized]);

  // Sidebar badge counts (refreshed whenever the section changes).
  useEffect(() => {
    if (!authorized) return;
    let live = true;
    api("/api/admin/overview")
      .then((r) => {
        if (!live) return;
        setBadges({
          kycPending: Number(r.stats?.kycPending || 0),
          ticketsOpen: Number(r.stats?.ticketsOpen || 0),
          stuckPending: Number(r.stats?.stuckPending || 0),
          emailFailed24h: Number(r.stats?.emailReceiptsFailed24h || 0),
        });
      })
      .catch(() => {});
    return () => { live = false; };
  }, [authorized, tab]);

  async function logout() {
    const sb = supabaseBrowser();
    if (sb) await sb.auth.signOut().catch(() => {});
    window.location.href = "/login";
  }

  if (checking) {
    return (
      <div className="adm-center">
        <Spinner size={34} />
        <p className="muted" style={{ marginTop: 12 }}>Checking admin access…</p>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="adm-center">
        <div className="adm-card" style={{ textAlign: "center", padding: 40, maxWidth: 560, width: "100%" }}>
          <ShieldCheck size={40} style={{ color: "#b42318" }} />
          <h2 style={{ marginTop: 10 }}>Admin access only</h2>
          <p className="muted">Admins only{adminEmail ? ` (${adminEmail})` : ""}. Sign in with the owner account.</p>
          <div className="adm-row" style={{ justifyContent: "center", marginTop: 16 }}>
            <a className="btn adm-btn-sm" href="/dashboard">Go to dashboard</a>
            <a className="btn adm-btn-sm" href="/admin/login">Switch to admin login</a>
            <button type="button" className="btn ghost adm-btn-sm" onClick={logout}>Log out</button>
          </div>
        </div>
      </div>
    );
  }

  const secProps: SectionProps = { notify, fail, go };

  const goTopSearch = () => {
    const term = topSearch.trim();
    if (!term) return;
    if (/^[0-9a-fA-F-]{36}$/.test(term) || /^\d{4,}$/.test(term)) { setFocusUserId(term); go("users"); return; }
    if (/^TXN\d+/i.test(term) || /^[0-9a-fA-F-]{8,}$/.test(term)) { go("transactions"); return; }
    if (/^[+]?[\d\s.-]{10,}$/.test(term)) { setFocusUserId(term); go("users"); return; }
    go("users");
  };

  const navMain: { id: SectionId; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={17} /> },
    { id: "users", label: "User Management", icon: <Users size={17} />, badge: badges.kycPending || undefined },
    { id: "transactions", label: "Transactions", icon: <ArrowLeftRight size={17} />, badge: badges.stuckPending || undefined },
    { id: "services", label: "VTU Services", icon: <Zap size={17} /> },
    { id: "pricing", label: "Pricing & Profit", icon: <Tag size={17} /> },
    { id: "providers", label: "API Providers", icon: <Server size={17} /> },
    { id: "gateways", label: "Payment Gateways", icon: <CreditCard size={17} /> },
    { id: "resellers", label: "Resellers & Agents", icon: <Network size={17} /> },
  ];
  const navMgmt: { id: SectionId; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "support", label: "Customer Support", icon: <LifeBuoy size={17} />, badge: badges.ticketsOpen || undefined },
    { id: "website", label: "Website Management", icon: <Globe size={17} /> },
    { id: "security", label: "Security & Admins", icon: <ShieldCheck size={17} /> },
    { id: "settings", label: "System Settings", icon: <Settings size={17} /> },
    { id: "email", label: "Email", icon: <Mail size={17} />, badge: badges.emailFailed24h || undefined },
  ];

  const navItem = (item: { id: SectionId; label: string; icon: React.ReactNode; badge?: number }) => (
    <button
      key={item.id}
      type="button"
      className={`adm-nav-item${tab === item.id ? " active" : ""}`}
      onClick={() => go(item.id)}
    >
      <span className="adm-nav-ico">{item.icon}</span>
      <span className="adm-nav-label">{item.label}</span>
      {item.badge ? <span className="adm-nav-badge">{item.badge}</span> : null}
    </button>
  );

  return (
    <div className="adm-layout">
      {sidebarOpen && <button type="button" aria-label="Close menu" className="adm-overlay" onClick={() => setSidebarOpen(false)} />}
      <aside className={`adm-sidebar${sidebarOpen ? " open" : ""}`}>
        <div className="adm-brand">
          <span className="logo-mark">1</span>
          <span className="adm-brand-text">
            <b>1PLUG</b>
            <small>Admin</small>
          </span>
          <button type="button" className="adm-hamb adm-brand-close" aria-label="Close menu" onClick={() => setSidebarOpen(false)}><X size={18} /></button>
        </div>

        <nav className="adm-nav">
          <div className="adm-nav-group">MAIN MENU</div>
          {navMain.map(navItem)}
          <div className="adm-nav-group">MANAGEMENT</div>
          {navMgmt.map(navItem)}
        </nav>

        <div className="adm-premium">
          <span className="adm-premium-ico"><Crown size={17} /></span>
          <h4>1PLUG Premium</h4>
          <p>Advanced analytics, priority support and custom reporting for your business.</p>
          <button type="button" onClick={() => setTab("settings")}>Upgrade Now <ArrowRight size={13} /></button>
        </div>

        <div className="adm-side-foot">
          <div className="adm-admin-chip">
            <span className="adm-avatar">{(adminEmail[0] || "?").toUpperCase()}</span>
            <span className="adm-admin-meta">
              <b>{adminEmail || "Admin"}</b>
              <small>Administrator</small>
            </span>
          </div>
          <a className="adm-nav-item" href="/dashboard">
            <span className="adm-nav-ico"><Globe size={17} /></span>
            <span className="adm-nav-label">View user site</span>
          </a>
          <button type="button" className="adm-nav-item danger" onClick={logout}>
            <span className="adm-nav-ico"><LogOut size={17} /></span>
            <span className="adm-nav-label">Logout</span>
          </button>
        </div>
      </aside>

      <div className="adm-main">
        <header className="adm-topbar">
          <button type="button" className="adm-hamb" aria-label="Open menu" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
          <label className="adm-searchbox">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search users, transactions, services…"
              value={topSearch}
              onChange={(e) => setTopSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); goTopSearch(); } }}
              aria-label="Search admin panel"
            />
          </label>
          <div className="adm-top-actions adm-topbar-actions">
            <span className="adm-status-pill"><span className="adm-status-dot" /><span className="lbl">System Online</span></span>
            <button type="button" className="adm-icon-btn" aria-label="Notifications" onClick={() => go(badges.ticketsOpen > 0 ? "support" : "dashboard")}>
              <Bell size={18} />
              {(badges.ticketsOpen + badges.kycPending + badges.stuckPending) > 0 && <span className="adm-icon-dot">{badges.ticketsOpen + badges.kycPending + badges.stuckPending}</span>}
            </button>
            <span className="adm-top-admin">
              <span className="adm-avatar">{(adminEmail[0] || "?").toUpperCase()}</span>
              <span className="adm-top-admin-name">Admin</span>
              <ChevronDown size={14} style={{ color: "#98a2b3" }} />
            </span>
          </div>
        </header>

        <main className="adm-content">
          {error && <ErrorPopup message={error} onClose={() => setError(null)} />}
          {notice && <div className="adm-notice">{notice}</div>}

          {tab === "dashboard" && <Overview {...secProps} setTab={setTab} />}
          {tab === "users" && (
            <>
              <div className="adm-subtabs">
                <button type="button" className={`adm-chip${usersSub === "list" ? " active" : ""}`} onClick={() => setUsersSub("list")}>
                  <Users size={14} /> All Users
                </button>
                <button type="button" className={`adm-chip${usersSub === "kyc" ? " active" : ""}`} onClick={() => setUsersSub("kyc")}>
                  <ShieldCheck size={14} /> KYC Queue
                  {badges.kycPending > 0 && <span className="adm-nav-badge">{badges.kycPending}</span>}
                </button>
              </div>
              {usersSub === "list" ? (
                <UsersSection {...secProps} focusUserId={focusUserId} />
              ) : (
                <KycSection {...secProps} />
              )}
            </>
          )}
          {tab === "transactions" && <TransactionsSection {...secProps} />}
          {tab === "services" && <ServicesSection {...secProps} />}
          {tab === "pricing" && <PricingSection {...secProps} />}
          {tab === "providers" && <ProvidersSection {...secProps} />}
          {tab === "gateways" && <GatewaysSection {...secProps} />}
          {tab === "resellers" && <ResellersSection {...secProps} />}
          {tab === "support" && <SupportSection {...secProps} />}
          {tab === "website" && <WebsiteSection {...secProps} />}
          {tab === "security" && <SecuritySection {...secProps} />}
          {tab === "settings" && <SettingsSection {...secProps} />}
          {tab === "email" && <EmailSection {...secProps} />}
        </main>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- overview */

function Overview({ go, setTab }: SectionProps & { setTab: (t: SectionId) => void }) {
  const [data, setData] = useState<any>(null);
  const [rangeDays, setRangeDays] = useState(7);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [hoverDay, setHoverDay] = useState<number | null>(null);

  const load = useCallback(async () => {
    try { setData(await api(`/api/admin/overview?days=${rangeDays}`)); } catch { /* keep last */ }
  }, [rangeDays]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [load]);

  if (!data) return <LoadingBlock label="Loading dashboard…" />;
  const { stats, totals, deltas, daily, services, recent } = data;
  const rangeLabel = rangeDays === 1 ? "Today" : rangeDays === 7 ? "Last 7 Days" : "Last 30 Days";

  const trend = (pct: number | null | undefined, invert = false) => {
    if (pct == null) return <span className="adm-trendnote">vs previous period</span>;
    const good = invert ? pct < 0 : pct > 0;
    const bad = invert ? pct > 0 : pct < 0;
    const cls = good ? " up" : bad ? " down" : "";
    return (
      <span>
        <span className={"adm-trend" + cls}>
          {pct > 0 ? <TrendingUp size={12} /> : pct < 0 ? <TrendingDown size={12} /> : null}
          {pct > 0 ? "+" : ""}{pct}%
        </span>
        <span className="adm-trendnote">vs previous period</span>
      </span>
    );
  };

  const sparkPoints = (vals: number[], color: string) => {
    const w = 260, h = 44, pad = 3;
    const max = Math.max(...vals, 1), min = Math.min(...vals, 0);
    const x = (i: number) => pad + (i * (w - pad * 2)) / Math.max(vals.length - 1, 1);
    const y = (v: number) => h - pad - ((v - min) / Math.max(max - min, 1)) * (h - pad * 2);
    const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    const last = vals.length - 1;
    return (
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" aria-hidden="true">
        <polygon points={`${x(0)},${h} ${pts} ${x(last)},${h}`} fill={color} opacity="0.12" stroke="none" />
        <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(last)} cy={y(vals[last])} r="3.2" fill={color} />
      </svg>
    );
  };

  const revSeries = daily.map((d: any) => Number(d.revenueNgn || 0));
  const txSeries = daily.map((d: any) => Number(d.txCount || 0));
  const usersSeries = daily.map((_: any, i: number) => {
    const endOfDay = new Date(daily[Math.min(i, daily.length - 1)].date + "T23:59:59");
    // cumulative signups up to that day
    return (data.userDates || []).filter((t: string) => new Date(t) <= endOfDay).length;
  });

  const statCards = [
    {
      label: "Total Transaction Value",
      sub: rangeDays === 1 ? "Today's completed purchases" : `Completed purchases · ${rangeLabel.toLowerCase()}`,
      value: formatNgn(Number(totals?.valueNgn || 0)),
      pct: deltas?.valuePct, chipBg: "#e7f6ee", chipFg: "#067647", icon: <Wallet size={17} />,
      spark: sparkPoints(revSeries, "#12b76a"),
    },
    {
      label: "Total Transactions",
      sub: "Completed + failed + pending",
      value: Number(totals?.txCount || 0).toLocaleString(),
      pct: deltas?.txPct, chipBg: "#e8eefc", chipFg: "#3538cd", icon: <ArrowDownUp size={17} />,
      spark: sparkPoints(txSeries, "#6172f3"),
    },
    {
      label: "Total Users",
      sub: "Registered accounts",
      value: Number(totals?.userCount || 0).toLocaleString(),
      pct: deltas?.usersPct, chipBg: "#fdeef4", chipFg: "#c01048", icon: <Users size={17} />,
      spark: sparkPoints(usersSeries, "#f0447c"),
    },
    {
      label: "Success Rate",
      sub: "Completed vs failed",
      value: totals?.successRate == null ? "—" : totals.successRate + "%",
      pct: deltas?.successPct, chipBg: "#fff4e0", chipFg: "#b54708", icon: <CircleCheck size={17} />,
      spark: sparkPoints(daily.map((d: any) => d.successRate == null ? 0 : Number(d.successRate)), "#f79009"),
    },
  ];

  // ---- revenue chart geometry ----
  const CW = 720, CH = 280, padL = 44, padR = 10, padT = 14, padB = 30;
  const plotW = CW - padL - padR, plotH = CH - padT - padB;
  const revMax = Math.max(...revSeries, 1);
  const txMax = Math.max(...txSeries, 1);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => revMax * f);
  const fmtAxis = (v: number) => (v >= 1000000 ? "₦" + (v / 1000000).toFixed(v % 1000000 === 0 ? 0 : 1) + "M" : v >= 1000 ? "₦" + Math.round(v / 1000) + "k" : "₦" + Math.round(v));
  const bx = (i: number) => padL + (plotW / Math.max(daily.length, 1)) * (i + 0.5);
  const barW = Math.min(44, (plotW / Math.max(daily.length, 1)) * 0.52);
  const by = (v: number) => padT + plotH - (v / revMax) * plotH;
  const ty = (v: number) => padT + plotH - (v / txMax) * plotH;
  const linePts = daily.map((d: any, i: number) => `${bx(i).toFixed(1)},${ty(Number(d.txCount)).toFixed(1)}`).join(" ");
  const hovered = hoverDay != null ? daily[hoverDay] : null;
  const tipLeft = hoverDay != null ? `${(bx(hoverDay) / CW) * 100}%` : "0%";
  const tipTop = hoverDay != null ? `${(by(Number(hovered.revenueNgn)) / CH) * 100}%` : "0%";

  // ---- donut geometry ----
  const svcColors: Record<string, string> = { airtime: "#12b76a", data: "#6172f3", tv: "#f0447c", electricity: "#f79009", others: "#98a2b3" };
  const donutR = 70, donutC = 2 * Math.PI * donutR;
  const donutTotal = services.reduce((s: number, x: any) => s + Number(x.total || 0), 0);
  let donutAcc = 0;
  const donutSegs = services.map((s: any) => {
    const share = donutTotal > 0 ? (Number(s.total || 0) / donutTotal) * donutC : 0;
    const seg = { ...s, dash: `${Math.max(share - 3, 0)} ${donutC}`, offset: -donutAcc };
    donutAcc += share;
    return seg;
  });
  const overallRate = totals?.successRate;

  const recentRows = (recent || []).slice(0, 6);
  const quickActions: { label: string; desc: string; icon: ReactNode; bg: string; fg: string; tab: SectionId }[] = [
    { label: "Add User", desc: "Create a new customer account", icon: <UserPlus size={16} />, bg: "#e7f6ee", fg: "#067647", tab: "users" },
    { label: "Create Wallet", desc: "Top up a user wallet balance", icon: <Wallet size={16} />, bg: "#e8eefc", fg: "#3538cd", tab: "users" },
    { label: "Manage Services", desc: "Configure VTU services & prices", icon: <Layers size={16} />, bg: "#fdeef4", fg: "#c01048", tab: "services" },
    { label: "Check API", desc: "View provider status & health", icon: <Activity size={16} />, bg: "#fff4e0", fg: "#b54708", tab: "providers" },
    { label: "View Reports", desc: "Download platform reports", icon: <FileBarChart2 size={16} />, bg: "#e7f6ee", fg: "#067647", tab: "providers" },
    { label: "System Settings", desc: "Platform & security settings", icon: <Settings size={16} />, bg: "#eef1f4", fg: "#44524b", tab: "settings" },
  ];

  return (
    <div>
      <div className="adm-ov-head">
        <div>
          <h2 className="adm-ov-title">Welcome back, Admin</h2>
          <p className="adm-ov-sub">Here&apos;s what&apos;s happening on 1PLUG today.</p>
        </div>
        <div className="adm-rangewrap">
          <button type="button" className="adm-rangebtn" onClick={() => setRangeOpen((o) => !o)} aria-haspopup="menu" aria-expanded={rangeOpen}>
            <CalendarRange size={15} /> {rangeLabel} <ChevronDown size={14} />
          </button>
          {rangeOpen && (
            <div className="adm-rangemenu" role="menu">
              {[{ d: 1, label: "Today" }, { d: 7, label: "Last 7 Days" }, { d: 30, label: "Last 30 Days" }].map((o) => (
                <button key={o.d} type="button" role="menuitem" className={rangeDays === o.d ? "sel" : ""} onClick={() => { setRangeDays(o.d); setHoverDay(null); setRangeOpen(false); }}>
                  {o.label} {rangeDays === o.d ? <Check size={14} /> : null}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="adm-statgrid">
        {statCards.map((c) => (
          <div key={c.label} className="adm-statcard">
            <div className="adm-statcard-top">
              <p className="adm-statlabel">{c.label}</p>
              <span className="adm-statchip" style={{ background: c.chipBg, color: c.chipFg }}>{c.icon}</span>
            </div>
            <div className="adm-statval">{c.value}</div>
            <div style={{ marginTop: 4 }}>{trend(c.pct)}</div>
            <div className="adm-spark">{c.spark}</div>
            <p style={{ fontSize: 11, color: "#9aa8a0", marginTop: 6 }}>{c.sub}</p>
          </div>
        ))}
      </div>

      {stats?.kycPending > 0 || stats?.ticketsOpen > 0 || stats?.stuckPending > 0 || stats?.emailReceiptsFailed24h > 0 || stats?.mzLowBalance ? (
        <div className="adm-alert warn">
          <AlertTriangle size={16} />
          <span>
            {[
              stats?.kycPending > 0 ? `${stats.kycPending} KYC application(s) awaiting review` : null,
              stats?.ticketsOpen > 0 ? `${stats.ticketsOpen} open support ticket(s)` : null,
              stats?.stuckPending > 0 ? `${stats.stuckPending} transaction(s) stuck pending >10m` : null,
              stats?.emailReceiptsFailed24h > 0 ? `${stats.emailReceiptsFailed24h} email receipt(s) failed in 24h` : null,
              stats?.mzLowBalance ? "MZ Telecoms balance is low" : null,
            ].filter(Boolean).join(" · ")}
          </span>
          <button type="button" className="adm-btn adm-btn-sm" style={{ marginLeft: "auto" }} onClick={() => go("support")}>Review</button>
        </div>
      ) : null}

      <div className="adm-charts">
        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3 className="adm-panel-title">Platform Overview</h3>
              <p className="adm-panel-sub">{rangeDays === 1 ? "Today" : `Last ${rangeDays} days`} · revenue vs transactions</p>
            </div>
            <div className="adm-legend">
              <span><span className="swatch" style={{ background: "#12b76a" }} /> Revenue (₦)</span>
              <span><span className="line-sw" /> Transactions</span>
            </div>
          </div>
          <div className="adm-chartwrap" onMouseLeave={() => setHoverDay(null)}>
            {hovered && (
              <div className="adm-chart-tip" style={{ left: tipLeft, top: tipTop }}>
                <b>{hovered.label}</b><br />
                Revenue: {formatNgn(Number(hovered.revenueNgn))}<br />
                Transactions: {Number(hovered.txCount).toLocaleString()}
              </div>
            )}
            <svg className="adm-chart" viewBox={`0 0 ${CW} ${CH}`} role="img" aria-label="Revenue and transactions chart">
              {yTicks.map((v, i) => (
                <g key={i}>
                  <line x1={padL} x2={CW - padR} y1={by(v)} y2={by(v)} stroke="#eef2ef" strokeWidth="1" />
                  <text x={padL - 8} y={by(v) + 3.5} textAnchor="end" fontSize="10" fill="#98a2b3">{fmtAxis(v)}</text>
                </g>
              ))}
              {daily.map((d: any, i: number) => {
                const h = Math.max(((Number(d.revenueNgn) / revMax) * plotH) || 0, Number(d.revenueNgn) > 0 ? 4 : 0);
                return (
                  <g key={d.date} onMouseEnter={() => setHoverDay(i)} style={{ cursor: "pointer" }}>
                    <rect x={bx(i) - barW / 2} y={padT + plotH - h} width={barW} height={h} rx="5" fill={hoverDay === i ? "#0a9d5c" : "#12b76a"} opacity={hoverDay == null || hoverDay === i ? 1 : 0.55} />
                    <rect x={bx(i) - plotW / Math.max(daily.length, 1) / 2} y={padT} width={plotW / Math.max(daily.length, 1)} height={plotH} fill="transparent" />
                    <text x={bx(i)} y={CH - 8} textAnchor="middle" fontSize="10.5" fill="#66756d">{d.label}</text>
                  </g>
                );
              })}
              <polyline points={linePts} fill="none" stroke="#12b76a" strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" pointerEvents="none" />
              {daily.map((d: any, i: number) => (
                <circle key={"p" + d.date} cx={bx(i)} cy={ty(Number(d.txCount))} r={hoverDay === i ? 4 : 2.6} fill="#fff" stroke="#12b76a" strokeWidth="2" pointerEvents="none" />
              ))}
            </svg>
          </div>
        </div>

        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3 className="adm-panel-title">Service Performance</h3>
              <p className="adm-panel-sub">Success rate by service</p>
            </div>
            <span style={{ color: "#98a2b3" }}><PieChart size={16} /></span>
          </div>
          <div className="adm-donutwrap">
            <div className="adm-donut">
              <svg width="168" height="168" viewBox="0 0 168 168">
                <circle cx="84" cy="84" r={donutR} fill="none" stroke="#eef2ef" strokeWidth="16" />
                {donutSegs.map((s: any) => (
                  <circle key={s.key} cx="84" cy="84" r={donutR} fill="none" stroke={svcColors[s.key]} strokeWidth="16"
                    strokeDasharray={s.dash} strokeDashoffset={s.offset} transform="rotate(-90 84 84)" strokeLinecap="butt" />
                ))}
              </svg>
              <div className="adm-donut-center">
                <b>{overallRate == null ? "—" : overallRate + "%"}</b>
                <span>Overall Success</span>
              </div>
            </div>
          </div>
          <div>
            {services.map((s: any) => (
              <div key={s.key} className="adm-svcrow">
                <span className="dot" style={{ background: svcColors[s.key] }} />
                <span>{s.label}</span>
                <span className="rate">{s.successRate == null ? "—" : s.successRate + "%"}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="adm-panel" style={{ marginBottom: 14 }}>
        <div className="adm-panel-head">
          <div>
            <h3 className="adm-panel-title">Recent Transactions</h3>
            <p className="adm-panel-sub">Latest activity across the platform</p>
          </div>
          <button type="button" className="adm-chip" onClick={() => go("transactions")}>View all <ArrowRight size={13} /></button>
        </div>
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr><th>Date &amp; Time</th><th>User</th><th>Service</th><th>Amount</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {recentRows.length === 0 ? (
                <tr><td colSpan={6} className="adm-empty">No transactions yet.</td></tr>
              ) : recentRows.map((t: any, i: number) => (
                <tr key={t.id || t.reference || i}>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtDate(t.created_at)}</td>
                  <td>{t.email || t.profiles?.email || t.profiles?.full_name || "—"}</td>
                  <td>{[t.category, t.provider, t.plan_name].filter(Boolean).join(" · ") || t.kind || "—"}</td>
                  <td>{formatNgn(Math.abs(Number(t.amount || 0)))}</td>
                  <td>{statusPill(t.status)}</td>
                  <td><button type="button" className="adm-chip" onClick={() => go("transactions")}>View</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="adm-panel">
        <div className="adm-panel-head">
          <div>
            <h3 className="adm-panel-title">Quick Actions</h3>
            <p className="adm-panel-sub">Jump straight to common tasks</p>
          </div>
        </div>
        <div className="adm-qa-grid">
          {quickActions.map((a) => (
            <button key={a.label} type="button" className="adm-qa-tile" onClick={() => { if (typeof a.tab === "string") setTab(a.tab); }}>
              <span className="ic" style={{ background: a.bg, color: a.fg }}>{a.icon}</span>
              <span>{a.label}</span>
              <span className="desc">{a.desc}</span>
              <span className="arr"><ArrowUpRight size={14} /></span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function UsersSection({ notify, fail, focusUserId }: SectionProps & { focusUserId?: string | null }) {
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [statusF, setStatusF] = useState("");
  const [walletF, setWalletF] = useState("");
  const [kycF, setKycF] = useState("");
  const [joinedDays, setJoinedDays] = useState(0);
  const [stats, setStats] = useState<any>(null);
  const [deltas, setDeltas] = useState<any>(null);
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [adjMode, setAdjMode] = useState<"credit" | "debit">("credit");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjNote, setAdjNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [cName, setCName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cPassword, setCPassword] = useState("");
  const detailRef = useRef<HTMLDivElement>(null);

  const buildParams = useCallback((forExport = false) => {
    const params = new URLSearchParams();
    if (appliedQ) params.set("q", appliedQ);
    if (statusF) params.set("status", statusF);
    if (walletF) params.set("wallet", walletF);
    if (kycF) params.set("kyc", kycF);
    if (joinedDays > 0) params.set("joinedDays", String(joinedDays));
    if (!forExport) {
      params.set("page", String(page));
      params.set("perPage", String(perPage));
    }
    return params;
  }, [appliedQ, statusF, walletF, kycF, joinedDays, page, perPage]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api(`/api/admin/users?${buildParams()}`);
      setUsers(r.users || []);
      setTotal(r.total || 0);
      setPerPage(r.perPage || 10);
      setStats(r.stats || null);
      setDeltas(r.deltas || null);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }, [buildParams, fail]);

  useEffect(() => { load(); }, [load]);

  const loadDetail = useCallback(
    async (id: string) => {
      try {
        setDetail(await api(`/api/admin/users/${id}`));
      } catch (e) {
        fail(e);
      }
    },
    [fail]
  );

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  // Wallet Management / Resellers can jump straight to a user's profile.
  useEffect(() => {
    if (focusUserId) setSelectedId(focusUserId);
  }, [focusUserId]);

  useEffect(() => {
    if (selectedId) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selectedId]);

  async function adjust() {
    const amt = Number(adjAmount);
    if (!selectedId || !amt || amt <= 0) return fail(new Error("Enter an amount above ₦0"));
    if (!window.confirm(`${adjMode === "credit" ? "Credit" : "Debit"} ${formatNgn(amt)} ${adjMode === "credit" ? "to" : "from"} this user?`))
      return;
    setBusy(true);
    try {
      const r = await api(`/api/admin/users/${selectedId}`, {
        method: "POST",
        body: JSON.stringify({ action: "adjust", amount: adjMode === "credit" ? amt : -amt, note: adjNote }),
      });
      notify(`Wallet adjusted — new balance ${formatNgn(r.balance)} (${r.reference})`);
      setAdjAmount("");
      setAdjNote("");
      await loadDetail(selectedId);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function sendEmailFor(id: string, action: "send_recovery" | "resend_confirmation") {
    setMenuId(null);
    setBusy(true);
    try {
      const r = await api(`/api/admin/users/${id}`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      notify(action === "send_recovery" ? `Password reset email sent to ${r.email}` : `Confirmation email resent to ${r.email}`);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function toggleBanFor(id: string, banned: boolean) {
    setMenuId(null);
    if (!window.confirm(banned ? "Ban this user? They will be signed out everywhere." : "Unban this user?"))
      return;
    setBusy(true);
    try {
      await api(`/api/admin/users/${id}`, { method: "POST", body: JSON.stringify({ action: banned ? "ban" : "unban" }) });
      notify(banned ? "User banned" : "User unbanned");
      await load();
      if (selectedId === id) await loadDetail(id);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function exportUsers() {
    setExporting(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/admin/users/export?${buildParams(true)}`, { headers });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "1plug-users.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      notify("Export downloaded");
    } catch (e) {
      fail(e);
    } finally {
      setExporting(false);
    }
  }

  function generatePassword() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    const buf = new Uint32Array(12);
    crypto.getRandomValues(buf);
    setCPassword([...buf].map((n) => chars[n % chars.length]).join(""));
  }

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cEmail.trim())) return fail(new Error("Enter a valid email address"));
    if (cPassword.length < 8) return fail(new Error("Password must be at least 8 characters"));
    setCreating(true);
    try {
      const r = await api("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({ action: "create", email: cEmail.trim(), password: cPassword, fullName: cName.trim(), phone: cPhone.trim() }),
      });
      notify(`User created — ${r.email}`);
      setShowCreate(false);
      setCName(""); setCEmail(""); setCPhone(""); setCPassword("");
      setPage(1);
      await load();
    } catch (err) {
      fail(err);
    } finally {
      setCreating(false);
    }
  }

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

  const initialsOf = (u: any) => {
    const name = (u.fullName || "").trim();
    if (name) {
      const parts = name.split(/\s+/);
      return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
    }
    const local = (u.email || "?").split("@")[0].replace(/[^a-zA-Z0-9]/g, "");
    return (local.slice(0, 2) || "?").toUpperCase();
  };

  const fmtJoined = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  };

  const trend = (pct: number | null | undefined) => {
    if (pct == null) return <span className="tx-trendnote">vs previous period</span>;
    const cls = pct > 0 ? " up" : pct < 0 ? " down" : "";
    return (
      <span className={"tx-trend" + cls}>
        {pct > 0 ? <TrendingUp size={12} /> : pct < 0 ? <TrendingDown size={12} /> : null}
        {pct > 0 ? "+" : ""}{pct}%
      </span>
    );
  };

  const statusPill2 = (u: any) =>
    u.suspended ? (
      <span className="txp-status bad"><span className="dot" />Suspended</span>
    ) : (
      <span className="txp-status ok"><span className="dot" />Active</span>
    );

  const kycPill = (s: string | null) => {
    if (s === "verified") return <span className="txp-status ok"><Check size={12} />Verified</span>;
    if (s === "pending") return <span className="txp-status warn"><span className="dot" />Pending</span>;
    if (s === "rejected") return <span className="txp-status bad"><span className="dot" />Rejected</span>;
    return <span className="muted">—</span>;
  };

  const statCards = [
    {
      bg: "#e9f8ef", icoBg: "#12b76a", ico: <Users size={19} />, wm: <Users size={58} />, wmColor: "#067647",
      value: stats ? Number(stats.totalUsers || 0).toLocaleString() : "—",
      label: "Total Users", trendNode: trend(deltas?.totalPct),
    },
    {
      bg: "#e9eefc", icoBg: "#6172f3", ico: <UserCheck size={19} />, wm: <UserCheck size={58} />, wmColor: "#3538cd",
      value: stats ? Number(stats.activeUsers || 0).toLocaleString() : "—",
      label: "Active Users", trendNode: trend(null),
    },
    {
      bg: "#fff3e0", icoBg: "#f79009", ico: <Ban size={19} />, wm: <Ban size={58} />, wmColor: "#b54708",
      value: stats ? Number(stats.suspendedUsers || 0).toLocaleString() : "—",
      label: "Suspended Users", trendNode: trend(null),
    },
    {
      bg: "#e3f6f0", icoBg: "#067647", ico: <BadgeCheck size={19} />, wm: <ShieldCheck size={58} />, wmColor: "#067647",
      value: stats ? Number(stats.kycVerified || 0).toLocaleString() : "—",
      label: "KYC Verified", trendNode: trend(deltas?.kycPct),
    },
  ];

  const isBanned = !!detail?.auth?.bannedUntil && new Date(detail.auth.bannedUntil).getTime() > Date.now();

  return (
    <>
      <div className="tx-head">
        <div className="txp-titlebox">
          <span className="txp-titleico"><Users size={19} /></span>
          <div>
            <h2 className="txp-title">Users</h2>
            <p className="txp-sub">Manage your platform users, view details and control access.</p>
          </div>
        </div>
        <div className="tx-headactions">
          <button type="button" className="tx-exportbtn" onClick={exportUsers} disabled={exporting}>
            <Download size={15} /> {exporting ? "Exporting…" : "Export Users"}
          </button>
          <button type="button" className="usr-addbtn" onClick={() => setShowCreate(true)}>
            <Plus size={15} /> Add User
          </button>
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
          <select value={statusF} onChange={(e) => { setStatusF(e.target.value); setPage(1); }} aria-label="Filter by status">
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
          <ChevronDown size={15} />
        </div>
        <div className="tx-selwrap">
          <select value={walletF} onChange={(e) => { setWalletF(e.target.value); setPage(1); }} aria-label="Filter by wallet">
            <option value="">All Wallets</option>
            <option value="funded">With balance</option>
            <option value="zero">Zero balance</option>
          </select>
          <ChevronDown size={15} />
        </div>
        <div className="tx-selwrap">
          <select value={kycF} onChange={(e) => { setKycF(e.target.value); setPage(1); }} aria-label="Filter by KYC status">
            <option value="">All KYC Status</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
            <option value="none">Not submitted</option>
          </select>
          <ChevronDown size={15} />
        </div>
        <div className="tx-selwrap">
          <select value={String(joinedDays)} onChange={(e) => { setJoinedDays(Number(e.target.value)); setPage(1); }} aria-label="Filter by registration date">
            <option value="0">All Time</option>
            <option value="1">Today</option>
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
          </select>
          <ChevronDown size={15} />
        </div>
        <form
          className="tx-searchbox"
          onSubmit={(e) => { e.preventDefault(); setAppliedQ(q.trim()); setPage(1); }}
        >
          <Search size={15} />
          <input placeholder="Search by name, email or phone…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
          <button type="submit" className="btn ghost adm-btn-sm"><Search size={14} /> Search</button>
        </form>
        <button type="button" className="usr-filterbtn" onClick={() => load()}>
          <ListFilter size={15} /> Filter
        </button>
      </div>

      <div className="adm-panel tx-tablepanel">
        {loading ? (
          <div className="adm-empty"><Spinner size={24} /></div>
        ) : (
          <div className="adm-tablewrap">
            <table className="adm-table">
              <thead>
                <tr><th>#</th><th>Avatar</th><th>Username</th><th>Full Name</th><th>Email</th><th>Phone</th><th>Plan</th><th>Status</th><th>KYC</th><th>Joined</th><th>Action</th></tr>
              </thead>
              <tbody>
                {users.map((u, i) => (
                  <tr key={u.id} style={selectedId === u.id ? { background: "#f2faf5" } : undefined}>
                    <td>{(page - 1) * perPage + i + 1}</td>
                    <td><span className="usr-avatar">{initialsOf(u)}</span></td>
                    <td title={u.accountId ? `Account ID: ${u.accountId}` : ""}>{(u.email || "").split("@")[0] || "—"}</td>
                    <td>{u.fullName || "—"}</td>
                    <td title={u.email || ""} style={{ maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis" }}>{u.email || "—"}</td>
                    <td>{u.phone || "—"}</td>
                    <td><span className="usr-plan">Free</span></td>
                    <td>{statusPill2(u)}</td>
                    <td>{kycPill(u.kycStatus)}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{fmtJoined(u.createdAt)}</td>
                    <td>
                      <div className="usr-actions">
                        <button type="button" className="usr-iconbtn" aria-label={`View ${u.email}`} onClick={() => setSelectedId(u.id)}><Eye size={15} /></button>
                        <button type="button" className="usr-iconbtn" aria-label={`Edit ${u.email}`} onClick={() => setSelectedId(u.id)}><Pencil size={14} /></button>
                        <div className="adm-menu-wrap">
                          <button type="button" className="usr-iconbtn" aria-label="More actions" onClick={() => setMenuId(menuId === u.id ? null : u.id)}><EllipsisVertical size={15} /></button>
                          {menuId === u.id && (
                            <div className="adm-menu">
                              <button onClick={() => toggleBanFor(u.id, !u.suspended)}>
                                <Ban size={14} /> {u.suspended ? "Unban user" : "Ban user"}
                              </button>
                              <button onClick={() => sendEmailFor(u.id, "send_recovery")}>
                                <Mail size={14} /> Send password reset
                              </button>
                              <button onClick={() => sendEmailFor(u.id, "resend_confirmation")}>
                                <Mail size={14} /> Resend confirmation
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr><td colSpan={11} className="adm-empty">No users found</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="tx-pager">
        <span>Showing {showFrom} – {showTo} of {total.toLocaleString()} users</span>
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
            <select value={String(perPage)} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }} aria-label="Users per page">
              {[10, 25, 50].map((n) => <option key={n} value={String(n)}>{n}</option>)}
            </select>
            <ChevronDown size={14} />
          </span>
        </div>
      </div>

      {selectedId && (
        <div className="adm-card" ref={detailRef} style={{ marginTop: 16 }}>
          <h2>User detail</h2>
          {!detail ? (
            <div className="adm-empty"><Spinner size={24} /></div>
          ) : (
            <>
              <dl className="adm-kv">
                <dt>Email</dt>
                <dd>{detail.auth?.email || detail.profile?.email || "—"}</dd>
                <dt>Account ID</dt>
                <dd style={{ fontFamily: "monospace" }}>{detail.profile?.user_code || "—"}</dd>
                <dt>Referred by</dt>
                <dd>{detail.referredBy ? <>{detail.referredBy.full_name || detail.referredBy.email} <span className="muted">(ID {detail.referredBy.user_code || "—"})</span></> : <span className="muted">None</span>}</dd>
                <dt>Referrals</dt>
                <dd>{detail.referralCount ?? 0} user{(detail.referralCount ?? 0) === 1 ? "" : "s"}</dd>
                <dt>Name</dt>
                <dd>{detail.profile?.full_name || "—"}</dd>
                <dt>Phone</dt>
                <dd>{detail.profile?.phone || "—"}</dd>
                <dt>Wallet balance</dt>
                <dd><b>{formatNgn(Number(detail.wallet?.balance || 0))}</b></dd>
                <dt>Last sign-in</dt>
                <dd>{fmtDate(detail.auth?.lastSignInAt)}</dd>
                <dt>Status</dt>
                <dd>{isBanned ? <Pill tone="bad">banned until {fmtDate(detail.auth.bannedUntil)}</Pill> : <Pill tone="ok">active</Pill>}</dd>
                <dt>KYC</dt>
                <dd>{detail.kyc ? <>{statusPill(detail.kyc.status)} <span className="muted">{String(detail.kyc.id_type || "").toUpperCase()}{detail.kyc.id_last4 ? ` ••••${detail.kyc.id_last4}` : ""} · {detail.kyc.legal_name || ""}</span></> : <span className="muted">Not submitted</span>}</dd>
                <dt>PalmPay account</dt>
                <dd>{detail.palmpay?.virtual_account_no ? <span style={{ fontFamily: "monospace" }}>{detail.palmpay.virtual_account_no}</span> : <span className="muted">None yet</span>} {detail.palmpay?.status ? statusPill(detail.palmpay.status) : null}</dd>
              </dl>

              <h3><Wallet size={15} style={{ verticalAlign: -2 }} /> Manual wallet adjustment</h3>
              <div className="adm-row">
                <select className="input" style={{ width: 130 }} value={adjMode} onChange={(e) => setAdjMode(e.target.value as any)}>
                  <option value="credit">Credit (+)</option>
                  <option value="debit">Debit (−)</option>
                </select>
                <input className="input" style={{ width: 150 }} type="number" min="1" step="0.01" placeholder="Amount ₦" value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} />
                <input className="input adm-grow" placeholder="Note (shown in their history), e.g. Goodwill credit" value={adjNote} onChange={(e) => setAdjNote(e.target.value)} />
                <button type="button" className="btn adm-btn-sm" disabled={busy} onClick={adjust}>
                  {busy ? <Spinner size={14} /> : null} Apply
                </button>
              </div>

              <div className="adm-actions" style={{ marginTop: 6 }}>
                <button type="button" className="btn ghost adm-btn-sm" disabled={busy} onClick={() => sendEmailFor(selectedId, "send_recovery")}>
                  <Mail size={13} /> Send password reset email
                </button>
                <button type="button" className="btn ghost adm-btn-sm" disabled={busy} onClick={() => sendEmailFor(selectedId, "resend_confirmation")}>
                  <Mail size={13} /> Resend confirmation email
                </button>
                {isBanned ? (
                  <button type="button" className="btn ghost adm-btn-sm" disabled={busy} onClick={() => toggleBanFor(selectedId, false)}>Unban user</button>
                ) : (
                  <button type="button" className="btn ghost adm-btn-sm" disabled={busy} onClick={() => toggleBanFor(selectedId, true)}>
                    <Ban size={14} /> Ban user
                  </button>
                )}
              </div>

              <h3>Recent transactions</h3>
              <div className="adm-tablewrap">
                <table className="adm-table">
                  <thead>
                    <tr><th>Reference</th><th>Type</th><th>Amount</th><th>Status</th><th>When</th></tr>
                  </thead>
                  <tbody>
                    {(detail.transactions || []).map((t: any) => (
                      <tr key={t.reference}>
                        <td style={{ fontFamily: "monospace", fontSize: 11 }}>{t.reference}</td>
                        <td>{t.category || t.kind}<div className="muted" style={{ fontSize: 11 }}>{t.description || ""}</div></td>
                        <td>{t.kind === "deposit" || t.kind === "refund" || (t.kind === "admin_adjustment" && t.description?.includes("+")) ? "+" : "−"}{formatNgn(Number(t.amount))}</td>
                        <td>{statusPill(t.status)}</td>
                        <td>{fmtDate(t.created_at)}</td>
                      </tr>
                    ))}
                    {(detail.transactions || []).length === 0 && (
                      <tr><td colSpan={5} className="adm-empty">No transactions yet</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {showCreate && (
        <div className="adm-modal-wrap" onClick={() => setShowCreate(false)}>
          <div className="adm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="adm-drawer-head" style={{ marginBottom: 0 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 500 }}>Add User</h3>
              <button className="adm-icon-btn" onClick={() => setShowCreate(false)} aria-label="Close"><X size={17} /></button>
            </div>
            <form onSubmit={createUser}>
              <div className="usr-createfields">
                <label>
                  Full name
                  <input className="input" placeholder="Customer name" value={cName} onChange={(e) => setCName(e.target.value)} />
                </label>
                <label>
                  Email address *
                  <input className="input" type="email" placeholder="customer@example.com" value={cEmail} onChange={(e) => setCEmail(e.target.value)} required />
                </label>
                <label>
                  Phone (optional)
                  <input className="input" placeholder="08012345678" value={cPhone} onChange={(e) => setCPhone(e.target.value)} />
                </label>
                <label>
                  Temporary password *
                  <span className="usr-pwrow">
                    <input className="input" placeholder="Min. 8 characters" value={cPassword} onChange={(e) => setCPassword(e.target.value)} required />
                    <button type="button" className="btn ghost adm-btn-sm" onClick={generatePassword}>Generate</button>
                  </span>
                </label>
              </div>
              <p className="muted" style={{ fontSize: 11.5, marginTop: 10 }}>
                The account is created confirmed and ready to use. Share the password with the customer securely — they can change it afterwards.
              </p>
              <div className="adm-actions" style={{ justifyContent: "flex-end", marginTop: 12 }}>
                <button type="button" className="btn ghost adm-btn-sm" onClick={() => setShowCreate(false)}>Cancel</button>
                <button type="submit" className="usr-addbtn" disabled={creating}>
                  <Plus size={15} /> {creating ? "Creating…" : "Create User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------------------------------------------------- transactions */

function ProvidersSection({ notify, fail, go }: { notify: (m: string) => void; fail: (e: any) => void; go: (tab: SectionId) => void }) {
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [iswBusy, setIswBusy] = useState(false);
  const [iswMsg, setIswMsg] = useState<string | null>(null);
  const [valCode, setValCode] = useState("");
  const [valCustomer, setValCustomer] = useState("");
  const [valBusy, setValBusy] = useState(false);
  const [valMsg, setValMsg] = useState<string | null>(null);
  const [statusF, setStatusF] = useState("");
  const [rangeDays, setRangeDays] = useState(7);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<Record<string, string>>({});
  const iswRef = useRef<HTMLDivElement | null>(null);
  const queueRef = useRef<HTMLDivElement | null>(null);

  const stampChecked = useCallback((id: string) => {
    setCheckedAt((prev) => ({ ...prev, [id]: new Date().toISOString() }));
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await api("/api/admin/providers");
      setData(d);
      const now = new Date().toISOString();
      setCheckedAt((prev) => ({ ...prev, mz: prev.mz || now, smeplug: prev.smeplug || now, paystack: prev.paystack || now }));
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  useEffect(() => { load(); }, [load]);

  async function process() {
    setBusy(true);
    try {
      const r = await api("/api/admin/providers", { method: "POST", body: JSON.stringify({ action: "process_topups" }) });
      if (r.run?.error) notify(`Top-up run: ${r.run.error}`);
      else notify(`Transferred ${formatNgn(r.run?.transferredAmount || 0)} to MZ (${r.run?.transferredCount || 0} transfers)`);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function testInterswitch(): Promise<string> {
    setIswBusy(true);
    setIswMsg(null);
    try {
      const cats = await api("/api/admin/interswitch", { method: "POST", body: JSON.stringify({ action: "categories" }) });
      const billers = await api("/api/admin/interswitch", { method: "POST", body: JSON.stringify({ action: "billers", categoryId: 4 }) });
      const msg = `Connected — ${(cats.categories || []).length} categories, ${billers.count ?? 0} mobile/recharge billers reachable.`;
      setIswMsg(msg);
      stampChecked("interswitch");
      return msg;
    } catch (e: any) {
      const msg = `Connection failed: ${e?.message || "unknown error"}`;
      setIswMsg(msg);
      return msg;
    } finally {
      setIswBusy(false);
    }
  }

  async function validateCustomer() {
    setValBusy(true);
    setValMsg(null);
    try {
      const v = await api("/api/admin/interswitch", {
        method: "POST",
        body: JSON.stringify({ action: "validate", paymentCode: valCode.trim(), customerId: valCustomer.trim() }),
      });
      setValMsg(v.success
        ? `Valid customer${v.fullName?.trim() ? ` — ${v.fullName.trim()}` : ""}${Number(v.amountKobo) > 0 ? ` · amount due ₦${(Number(v.amountKobo) / 100).toLocaleString()}` : ""} (code ${v.responseCode})`
        : `Not valid — code ${v.responseCode}${v.responseDescription ? ` · ${v.responseDescription}` : ""}`);
    } catch (e: any) {
      setValMsg(`Validation failed: ${e?.message || "unknown error"}`);
    } finally {
      setValBusy(false);
    }
  }

  async function testProvider(r: any) {
    setMenuFor(null);
    if (r.id === "vtpass") {
      notify("VTpass is retired — airtime/data now run on SMEPlug and cable/electricity/exam on MZ Telecoms.");
      return;
    }
    setTestingId(r.id);
    try {
      if (r.id === "mz" || r.id === "smeplug") {
        const res = await api("/api/admin/suppliers", { method: "POST", body: JSON.stringify({ action: "test", supplier: r.id }) });
        stampChecked(r.id);
        notify(res?.balance != null ? `${r.name} connection OK — float ${formatNgn(Number(res.balance))}` : `${r.name} connection OK`);
        await load();
      } else if (r.id === "interswitch") {
        notify(await testInterswitch());
      } else if (r.id === "paystack") {
        await load();
        stampChecked("paystack");
        notify("Paystack balances refreshed");
      }
    } catch (e: any) {
      notify(`${r.name} test failed: ${e?.message || "unknown error"}`);
    } finally {
      setTestingId(null);
    }
  }

  async function testAll() {
    setTestingId("__all");
    const out: string[] = [];
    for (const [id, label] of [["mz", "MZ Telecoms"], ["smeplug", "SMEPlug"]] as const) {
      try {
        const res = await api("/api/admin/suppliers", { method: "POST", body: JSON.stringify({ action: "test", supplier: id }) });
        stampChecked(id);
        out.push(`${label} OK${res?.balance != null ? ` (${formatNgn(Number(res.balance))})` : ""}`);
      } catch {
        out.push(`${label} FAILED`);
      }
    }
    try {
      const cats = await api("/api/admin/interswitch", { method: "POST", body: JSON.stringify({ action: "categories" }) });
      stampChecked("interswitch");
      out.push(`Interswitch OK (${(cats.categories || []).length} categories)`);
    } catch {
      out.push("Interswitch FAILED");
    }
    await load();
    notify(`Provider check — ${out.join(" · ")}`);
    setTestingId(null);
  }

  function openTool(r: any) {
    setMenuFor(null);
    const el = r.tool === "isw" ? iswRef.current : queueRef.current;
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const rel = (iso: string) => {
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return "Just now";
    if (s < 3600) { const m = Math.floor(s / 60); return `${m} min${m === 1 ? "" : "s"} ago`; }
    if (s < 86400) { const h = Math.floor(s / 3600); return `${h} hour${h === 1 ? "" : "s"} ago`; }
    const d = Math.floor(s / 86400);
    return `${d} day${d === 1 ? "" : "s"} ago`;
  };

  if (!data)
    return (
      <div className="adm-empty">
        <Spinner size={26} /> <span style={{ marginLeft: 8 }}>Loading providers…</span>
      </div>
    );

  const p = data.providers;
  const psBal = p.paystackBalanceNgn ? p.paystackBalanceNgn["NGN"] : null;
  const overall = data.success30?.overall ?? null;
  const lowCount = (p.mzLowBalance ? 1 : 0) + (p.smeLowBalance ? 1 : 0);

  const provRows: any[] = [
    {
      id: "mz", name: "MZ Telecoms", sub: "Primary Supplier · Cable, Electricity, Exam & ID Slips",
      initials: "MZ", color: "#067647", tool: "queue", priority: 1,
      active: !!p.mzConfigured, low: !!p.mzLowBalance,
      status: !p.mzConfigured ? { label: "Inactive", cls: "mut" } : p.mzLowBalance ? { label: "Low Balance", cls: "warn" } : { label: "Active", cls: "ok" },
      success: data.success30?.mz ?? null, balance: p.mzBalanceNgn == null ? null : Number(p.mzBalanceNgn),
    },
    {
      id: "smeplug", name: "SMEPlug", sub: "Main Supplier · Airtime & Data",
      initials: "SM", color: "#dc6803", tool: "queue", priority: 2,
      active: !!p.smeConfigured, low: !!p.smeLowBalance,
      status: !p.smeConfigured ? { label: "Inactive", cls: "mut" } : p.smeLowBalance ? { label: "Low Balance", cls: "warn" } : { label: "Active", cls: "ok" },
      success: data.success30?.smeplug ?? null, balance: p.smeBalanceNgn == null ? null : Number(p.smeBalanceNgn),
    },
    {
      id: "paystack", name: "Paystack", sub: "Funding Gateway · Wallet Funding & MZ Top-ups",
      initials: "PS", color: "#0077b6", tool: "queue", priority: 3,
      active: !!p.paystackLive, low: false,
      status: p.paystackLive ? { label: "Active", cls: "ok" } : { label: "Inactive", cls: "mut" },
      success: null, balance: psBal == null ? null : Number(psBal),
    },
    {
      id: "interswitch", name: "Interswitch",
      sub: p.interswitch?.env === "production" ? "Validation Provider · Quickteller Bills" : "Validation Only · Sandbox (Quickteller)",
      initials: "IS", color: "#d92d20", tool: "isw", priority: 4,
      active: !!p.interswitch?.configured && p.interswitch?.env === "production", low: false,
      status: !p.interswitch?.configured ? { label: "Inactive", cls: "mut" } : p.interswitch?.env === "production" ? { label: "Active", cls: "ok" } : { label: "Sandbox", cls: "warn" },
      success: null, balance: null,
    },
    {
      id: "vtpass", name: "VTpass", sub: "Retired · Replaced by SMEPlug & MZ Telecoms",
      initials: "VT", color: "#6941c6", tool: null, priority: 5,
      active: false, low: false,
      status: { label: "Inactive", cls: "mut" },
      success: null, balance: null,
    },
  ];

  const activeCount = provRows.filter((r) => r.active).length;
  const visibleRows = provRows.filter((r) => {
    if (statusF === "active" && !r.active) return false;
    if (statusF === "inactive" && (r.active || r.status.label !== "Inactive")) return false;
    if (statusF === "low" && !r.low) return false;
    if (statusF === "sandbox" && r.status.label !== "Sandbox") return false;
    return true;
  });

  const statCards = [
    {
      bg: "#e9f8ef", icoBg: "#12b76a", ico: <CircleCheck size={19} />, wm: <Layers size={58} />, wmColor: "#067647",
      value: String(provRows.length), label: "Total Providers", note: "All integrations",
    },
    {
      bg: "#e9f8ef", icoBg: "#12b76a", ico: <Play size={19} />, wm: <Play size={58} />, wmColor: "#067647",
      value: String(activeCount), label: "Active Providers", note: "Vending & funding live",
    },
    {
      bg: "#fff3e0", icoBg: "#f79009", ico: <Pause size={19} />, wm: <Pause size={58} />, wmColor: "#b54708",
      value: String(provRows.length - activeCount), label: "Inactive Providers", note: "Sandbox or retired",
    },
    {
      bg: "#e9eefc", icoBg: "#6172f3", ico: <ChartColumn size={19} />, wm: <ChartColumn size={58} />, wmColor: "#3538cd",
      value: overall == null ? "—" : `${overall}%`, label: "Success Rate", note: "Purchases · 30 days",
    },
    {
      bg: "#fdecea", icoBg: "#f04438", ico: <AlertTriangle size={19} />, wm: <AlertTriangle size={58} />, wmColor: "#b42318",
      value: String(lowCount), label: "Low Balance", note: "Top up supplier float",
    },
  ];

  // Performance chart (daily purchase success rate, real ledger data)
  const perf: { date: string; rate: number | null }[] = (data.performance || []).slice(-rangeDays);
  const CW = 620, CH = 200, padL = 42, padR = 14, padT = 14, padB = 30;
  const plotW = CW - padL - padR, plotH = CH - padT - padB;
  const cx = (i: number) => padL + (perf.length <= 1 ? plotW / 2 : (i * plotW) / (perf.length - 1));
  const cy = (rate: number) => padT + ((100 - rate) / 100) * plotH;
  const pts = perf.map((d, i) => (d.rate == null ? null : { x: cx(i), y: cy(d.rate), date: d.date, rate: d.rate })).filter(Boolean) as { x: number; y: number; date: string; rate: number }[];
  const labelStep = perf.length > 14 ? 5 : perf.length > 7 ? 2 : 1;
  const fmtDay = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  const quickActions = [
    {
      ico: <RefreshCw size={17} />, icoBg: "#e9f8ef", icoFg: "#067647", green: false,
      title: "Refresh Balances", sub: "Reload live provider status",
      onClick: () => load(), disabled: false,
    },
    {
      ico: <ArrowDownUp size={17} />, icoBg: "#e9f8ef", icoFg: "#067647", green: true,
      title: "Process MZ Top-ups", sub: "Replenish MZ float now",
      onClick: () => process(), disabled: busy,
    },
    {
      ico: <FileText size={17} />, icoBg: "#e9eefc", icoFg: "#3538cd", green: false,
      title: "View Logs", sub: "Check API activity logs",
      onClick: () => go("security"), disabled: false,
    },
    {
      ico: <Settings2 size={17} />, icoBg: "#fff3e0", icoFg: "#b54708", green: false,
      title: "Interswitch Tools", sub: "Test connection & validate",
      onClick: () => iswRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), disabled: false,
    },
  ];

  return (
    <>
      <div className="tx-head">
        <div className="txp-titlebox">
          <span className="txp-titleico"><Layers size={19} /></span>
          <div>
            <h2 className="txp-title">API Providers</h2>
            <p className="txp-sub">Manage your VTU API providers, monitor performance and set priority.</p>
          </div>
        </div>
        <div className="tx-headactions">
          <button type="button" className="usr-addbtn" disabled={testingId === "__all"} onClick={testAll}>
            {testingId === "__all" ? <Spinner size={14} /> : <Play size={14} />} {testingId === "__all" ? "Testing…" : "Test All Providers"}
          </button>
        </div>
      </div>

      <div className="prov-statgrid">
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

      <div className="adm-panel tx-tablepanel">
        <div className="prov-listhead">
          <div className="prov-listtitle"><Layers size={18} style={{ color: "#067647" }} /> API Providers List</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <div className="tx-selwrap">
              <select value={statusF} onChange={(e) => setStatusF(e.target.value)} aria-label="Filter by status">
                <option value="">All Status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="low">Low Balance</option>
                <option value="sandbox">Sandbox</option>
              </select>
              <ChevronDown size={15} />
            </div>
            <button type="button" className="usr-filterbtn" onClick={load}><RefreshCw size={14} /> Refresh</button>
          </div>
        </div>

        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>#</th><th>Provider Name</th><th>Status</th><th>Priority</th><th>Success Rate</th>
                <th>Avg Response</th><th>Balance</th><th>Last Check</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((r, i) => (
                <tr key={r.id}>
                  <td>{i + 1}</td>
                  <td>
                    <span className="svc-cell">
                      <span className="svc-ava" style={{ background: r.color }}>{r.initials}</span>
                      <span>
                        <span style={{ fontWeight: 500, color: "#101828" }}>{r.name}</span>
                        <span className="prov-name-sub">{r.sub}</span>
                      </span>
                    </span>
                  </td>
                  <td><span className={`txp-status ${r.status.cls}`}><span className="dot" />{r.status.label}</span></td>
                  <td>
                    <span className="prov-priority" style={{ color: r.active ? "#067647" : "#98a2b3" }}>
                      <Star size={12} /> {r.priority}
                    </span>
                  </td>
                  <td>{r.success == null ? <span className="muted">—</span> : <span className="prov-success">{r.success}%</span>}</td>
                  <td className="muted">—</td>
                  <td>
                    {r.balance == null ? (
                      <span className="muted">—</span>
                    ) : (
                      <span className={r.low ? "prov-balance-low" : undefined} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        {formatNgn(r.balance)}{r.low ? <AlertTriangle size={13} /> : null}
                      </span>
                    )}
                  </td>
                  <td>
                    {checkedAt[r.id] ? (
                      <span className="prov-checked"><CircleCheck size={14} /> {rel(checkedAt[r.id])}</span>
                    ) : (
                      <span className="muted">Never</span>
                    )}
                  </td>
                  <td>
                    <div className="usr-actions">
                      {r.id === "vtpass" ? (
                        <button type="button" className="prov-retired" onClick={() => testProvider(r)}>Retired</button>
                      ) : (
                        <button type="button" className="prov-testbtn" disabled={testingId === r.id} onClick={() => testProvider(r)}>
                          {testingId === r.id ? <Spinner size={12} /> : <Play size={12} />} Test
                        </button>
                      )}
                      <button
                        type="button" className="usr-iconbtn" aria-label={`Open ${r.name} tools`}
                        onClick={() => r.tool ? openTool(r) : notify("VTpass is retired — there is nothing to configure.")}
                      >
                        <Pencil size={15} />
                      </button>
                      <div className="adm-menu-wrap">
                        <button
                          type="button" className="usr-iconbtn" aria-label={`${r.name} actions`}
                          onClick={() => setMenuFor(menuFor === r.id ? null : r.id)}
                        >
                          <EllipsisVertical size={16} />
                        </button>
                        {menuFor === r.id && (
                          <>
                            <div className="tx-filter-backdrop" onClick={() => setMenuFor(null)} />
                            <div className="adm-menu" role="menu" style={{ zIndex: 60 }}>
                              <button type="button" role="menuitem" onClick={() => testProvider(r)}><Play size={14} /> Test connection</button>
                              {r.tool && (
                                <button type="button" role="menuitem" onClick={() => openTool(r)}><Settings2 size={14} /> Open tools</button>
                              )}
                              <button type="button" role="menuitem" onClick={() => { setMenuFor(null); go("security"); }}><FileText size={14} /> View logs</button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
              {visibleRows.length === 0 && (
                <tr><td colSpan={9} className="adm-empty">No providers match this filter</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="prov-details">
          <span>MZ auto top-up <b>{p.mzAutoTopup ? "ON" : "OFF"}</b> · min batch <b>{formatNgn(p.mzTopupMinNgn || 0)}</b></span>
          {Number(p.mzLowBalanceThresholdNgn) > 0 && <span>MZ low-float alert below <b>{formatNgn(Number(p.mzLowBalanceThresholdNgn))}</b></span>}
          {p.smeConfigured && Number(p.smeLowBalanceThresholdNgn) > 0 && <span>SMEPlug low-float alert below <b>{formatNgn(Number(p.smeLowBalanceThresholdNgn))}</b></span>}
          <span>Platform markup <b>{p.markupPercent}%</b></span>
          {p.interswitch?.configured && p.interswitch?.terminalId && <span>Interswitch terminal <b>{p.interswitch.terminalId}</b></span>}
          <span>Success rate = completed ÷ (completed + failed) purchases, 30 days</span>
        </div>
      </div>

      <div className="prov-split">
        <div className="adm-card" style={{ margin: 0 }}>
          <div className="prov-cardhead">
            <div className="prov-listtitle"><ChartColumn size={18} style={{ color: "#067647" }} /> Provider Performance</div>
            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <span className="prov-legend"><span className="prov-legend-dot" /> Success Rate</span>
              <div className="tx-selwrap">
                <select value={rangeDays} onChange={(e) => setRangeDays(Number(e.target.value))} aria-label="Performance range">
                  <option value={7}>Last 7 Days</option>
                  <option value={30}>Last 30 Days</option>
                </select>
                <ChevronDown size={15} />
              </div>
            </div>
          </div>
          {pts.length === 0 ? (
            <p className="muted" style={{ fontSize: 12.5, margin: "10px 4px 16px" }}>
              No purchases in this period yet — the daily success rate will appear here once customers buy airtime, data, cable or exam PINs.
            </p>
          ) : (
            <svg className="prov-chart" viewBox={`0 0 ${CW} ${CH}`} role="img" aria-label="Daily purchase success rate">
              {[0, 25, 50, 75, 100].map((g) => (
                <g key={g}>
                  <line x1={padL} x2={CW - padR} y1={cy(g)} y2={cy(g)} stroke="#eaecf0" strokeWidth="1" />
                  <text x={padL - 8} y={cy(g) + 3} textAnchor="end" fontSize="10" fill="#98a2b3">{g}%</text>
                </g>
              ))}
              {pts.length > 1 && (
                <polyline points={pts.map((pt) => `${pt.x},${pt.y}`).join(" ")} fill="none" stroke="#12b76a" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              )}
              {pts.map((pt) => (
                <circle key={pt.date} cx={pt.x} cy={pt.y} r="3.5" fill="#12b76a" stroke="#fff" strokeWidth="1.5">
                  <title>{`${fmtDay(pt.date)} — ${pt.rate}% success`}</title>
                </circle>
              ))}
              {perf.map((d, i) => (i % labelStep === 0 || i === perf.length - 1 ? (
                <text key={d.date} x={cx(i)} y={CH - 8} textAnchor={i === perf.length - 1 ? "end" : i === 0 ? "start" : "middle"} fontSize="10" fill="#98a2b3">{fmtDay(d.date)}</text>
              ) : null))}
            </svg>
          )}
        </div>

        <div className="adm-card" style={{ margin: 0 }}>
          <div className="prov-listtitle" style={{ marginBottom: 12 }}><CircleCheck size={18} style={{ color: "#067647" }} /> Quick Actions</div>
          <div className="prov-qa-grid">
            {quickActions.map((a) => (
              <button key={a.title} type="button" className="prov-qa" disabled={a.disabled} onClick={a.onClick}>
                <span className="prov-qa-ico" style={{ background: a.icoBg, color: a.icoFg }}>{a.ico}</span>
                <span>
                  <span className={`prov-qa-title${a.green ? " green" : ""}`}>{a.title}</span>
                  <span className="prov-qa-sub">{a.sub}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="adm-card prov-scroll" ref={iswRef} style={{ marginTop: 14 }}>
        <div className="adm-row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Interswitch (Quickteller)</h2>
          <div className="adm-actions">
            <button type="button" className="btn adm-btn-sm" disabled={iswBusy || !p.interswitch?.configured} onClick={() => { void testInterswitch(); }}>
              {iswBusy ? <Spinner size={14} /> : <RefreshCw size={14} />} Test connection
            </button>
          </div>
        </div>
        <div style={{ display: "grid", gap: 8, fontSize: 13, marginTop: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span className="muted">Status</span><span>{!p.interswitch?.configured ? <Pill tone="mut">Not configured</Pill> : p.interswitch.env === "production" ? <Pill tone="ok">Live</Pill> : <Pill tone="warn">Sandbox — testing only</Pill>}</span></div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span className="muted">Terminal ID</span><span style={{ fontFamily: "monospace" }}>{p.interswitch?.terminalId || "—"}</span></div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span className="muted">Reference prefix</span><span style={{ fontFamily: "monospace" }}>{p.interswitch?.referencePrefix || "—"}</span></div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span className="muted">API URL</span><span style={{ fontFamily: "monospace", fontSize: 11, wordBreak: "break-all" }}>{p.interswitch?.baseUrl || "—"}</span></div>
        </div>
        <p className="muted" style={{ fontSize: 12, margin: "12px 0 0" }}>
          Vending is <b>not</b> routed to Interswitch yet — SMEPlug (airtime/data) and MZ (cable/electricity/exam) remain active.
          Switch-over happens after Interswitch go-live approval, a rate-card comparison, and wiring the vending routes.
        </p>
        {iswMsg && <p style={{ fontSize: 12, margin: "10px 0 0", color: iswMsg.startsWith("Connected") ? "#0e7a45" : "#b91c1c" }}>{iswMsg}</p>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          <input className="input" style={{ maxWidth: 190 }} placeholder="Payment code (e.g. 11310)" value={valCode} onChange={(e) => setValCode(e.target.value)} />
          <input className="input" style={{ maxWidth: 240 }} placeholder="Customer ID / IUC / meter no." value={valCustomer} onChange={(e) => setValCustomer(e.target.value)} />
          <button type="button" className="btn ghost adm-btn-sm" disabled={valBusy || !p.interswitch?.configured || !valCode.trim() || !valCustomer.trim()} onClick={validateCustomer}>
            {valBusy ? <Spinner size={14} /> : <RefreshCw size={14} />} Validate customer
          </button>
        </div>
        <p className="muted" style={{ fontSize: 11, margin: "8px 0 0" }}>
          Sandbox examples: DAARSAT cable — code <span style={{ fontFamily: "monospace" }}>11310</span>, IUC <span style={{ fontFamily: "monospace" }}>01890003338</span> ·
          Abuja electricity — code <span style={{ fontFamily: "monospace" }}>051758901</span>, meter <span style={{ fontFamily: "monospace" }}>12345678910</span>
        </p>
        {valMsg && <p style={{ fontSize: 12, margin: "8px 0 0", color: valMsg.startsWith("Valid") ? "#0e7a45" : "#b91c1c" }}>{valMsg}</p>}
      </div>

      <div className="adm-card prov-scroll" ref={queueRef} style={{ marginTop: 14 }}>
        <div className="adm-row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>MZ replenishment queue</h2>
          <div className="adm-actions">
            <button type="button" className="btn adm-btn-sm" disabled={busy} onClick={process}>
              {busy ? <Spinner size={14} /> : <RefreshCw size={14} />} Process now
            </button>
            <button type="button" className="btn ghost adm-btn-sm" onClick={load}><RefreshCw size={14} /> Refresh</button>
          </div>
        </div>
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr><th>Reference</th><th>Purchase</th><th>Amount</th><th>Status</th><th>Attempts</th><th>Last error</th></tr>
            </thead>
            <tbody>
              {(data.topupQueue || []).map((t: any) => (
                <tr key={t.id}>
                  <td style={{ fontFamily: "monospace", fontSize: 11 }}>{t.reference}</td>
                  <td style={{ fontFamily: "monospace", fontSize: 11 }}>{t.purchase_reference}</td>
                  <td>{formatNgn(Number(t.amount ?? t.amount_naira))}</td>
                  <td>{statusPill(t.status === "transferred" ? "completed" : t.status)}</td>
                  <td>{t.attempts}</td>
                  <td className="muted" style={{ fontSize: 11 }}>{t.last_error || "—"}</td>
                </tr>
              ))}
              {(data.topupQueue || []).length === 0 && (
                <tr><td colSpan={6} className="adm-empty">Queue is empty — no pending replenishments</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/* -------------------------------------------------------------- support */

function SupportSection({ notify, fail }: { notify: (m: string) => void; fail: (e: any) => void }) {
  const [tickets, setTickets] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api("/api/admin/tickets");
      setTickets(r.tickets || []);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }, [fail]);

  useEffect(() => { load(); }, [load]);

  const selected = tickets.find((t) => t.id === selectedId) || null;

  async function send(status?: string) {
    if (!selected) return;
    setBusy(true);
    try {
      await api(`/api/admin/tickets/${selected.id}`, {
        method: "POST",
        body: JSON.stringify({ reply: reply.trim() || undefined, status }),
      });
      notify(status === "closed" ? "Ticket closed" : "Reply sent");
      setReply("");
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const openCount = tickets.filter((t) => t.status !== "closed").length;
  const closedCount = tickets.filter((t) => t.status === "closed").length;
  const awaitingReply = tickets.filter((t) => t.status !== "closed" && !t.admin_reply).length;
  const supStats = [
    {
      bg: "#e9f8ef", icoBg: "#12b76a", ico: <Inbox size={19} />, wm: <Inbox size={58} />, wmColor: "#067647",
      value: loading ? "—" : String(tickets.length), label: "Total Tickets", note: "in the support inbox",
    },
    {
      bg: "#e9eefc", icoBg: "#6172f3", ico: <LifeBuoy size={19} />, wm: <LifeBuoy size={58} />, wmColor: "#3538cd",
      value: String(openCount), label: "Open Tickets", note: "being handled",
    },
    {
      bg: "#fff3e0", icoBg: "#f79009", ico: <Clock size={19} />, wm: <Clock size={58} />, wmColor: "#b54708",
      value: String(awaitingReply), label: "Awaiting First Reply", note: "no admin reply yet",
    },
    {
      bg: "#f4e9fd", icoBg: "#6941c6", ico: <CircleCheck size={19} />, wm: <CircleCheck size={58} />, wmColor: "#6941c6",
      value: String(closedCount), label: "Closed Tickets", note: "resolved conversations",
    },
  ];

  return (
    <>
      <div className="tx-head">
        <div className="txp-titlebox">
          <span className="txp-titleico"><Headphones size={19} /></span>
          <div>
            <h2 className="txp-title">Customer Support</h2>
            <p className="txp-sub">Support tickets from your customers — reply, close and reopen any conversation.</p>
          </div>
        </div>
        <div className="tx-headactions">
          <button type="button" className="usr-filterbtn" onClick={load}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>

      <div className="tx-statgrid">
        {supStats.map((c) => (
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

      <div className="adm-panel tx-tablepanel">
        <div className="prov-listhead">
          <div className="prov-listtitle"><Inbox size={18} style={{ color: "#067647" }} /> Support Tickets</div>
          <span className="muted" style={{ fontSize: 12 }}>{tickets.length} total</span>
        </div>
            {loading ? (
        <div className="adm-empty"><Spinner size={24} /></div>
      ) : tickets.length === 0 ? (
        <div className="adm-empty">No support tickets yet</div>
      ) : (
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr><th>Subject</th><th>User</th><th>Category</th><th>Status</th><th>Updated</th><th></th></tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id} style={selectedId === t.id ? { background: "#f2faf5" } : undefined}>
                  <td><b>{t.subject}</b><div className="muted" style={{ fontSize: 11 }}>{(t.message || "").slice(0, 80)}…</div></td>
                  <td>{t.email || t.user_id.slice(0, 8) + "…"}</td>
                  <td>{t.category}</td>
                  <td>{statusPill(t.status)}</td>
                  <td>{fmtDate(t.updated_at)}</td>
                  <td>
                    <button type="button" className="usr-filterbtn" onClick={() => setSelectedId(t.id)}>
                      {selectedId === t.id ? "Open" : "Open"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="sup-detail">
          <h3 style={{ marginTop: 0 }}>{selected.subject}</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{selected.message}</p>
          {selected.admin_reply && (
            <div className="adm-notice" style={{ background: "#eef6ff", color: "#175cd3" }}>
              <b>Your reply:</b> {selected.admin_reply}
            </div>
          )}
          <textarea
            className="input"
            rows={4}
            placeholder="Write a reply for the user…"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />
          <div className="adm-actions" style={{ marginTop: 10 }}>
            <button type="button" className="usr-addbtn" disabled={busy || !reply.trim()} onClick={() => send()}>
              {busy ? <Spinner size={14} /> : null} Send reply
            </button>
            {selected.status !== "closed" ? (
              <button type="button" className="btn ghost adm-btn-sm" disabled={busy} onClick={() => send("closed")}>Close ticket</button>
            ) : (
              <button type="button" className="btn ghost adm-btn-sm" disabled={busy} onClick={() => send("open")}>Reopen</button>
            )}
          </div>
        </div>
      )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ kyc */

function KycSection({ notify, fail }: { notify: (m: string) => void; fail: (e: any) => void }) {
  const [apps, setApps] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api("/api/admin/kyc?status=pending");
      setApps(r.applications || []);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }, [fail]);

  useEffect(() => { load(); }, [load]);

  async function decide(userId: string, decision: "verified" | "rejected") {
    if (!window.confirm(`${decision === "verified" ? "Verify" : "Reject"} this KYC application?`)) return;
    setBusyId(userId);
    try {
      await api(`/api/admin/kyc/${userId}`, {
        method: "POST",
        body: JSON.stringify({ decision, note: notes[userId] || "" }),
      });
      notify(`KYC ${decision}`);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusyId(null);
    }
  }

  const oldestIso = apps.length ? apps.map((a) => a.created_at).sort()[0] : null;
  const oldestDays = oldestIso ? Math.floor((Date.now() - new Date(oldestIso).getTime()) / 86400000) : null;
  const kycStats = [
    {
      bg: "#fff3e0", icoBg: "#f79009", ico: <Clock size={19} />, wm: <Clock size={58} />, wmColor: "#b54708",
      value: loading ? "—" : String(apps.length), label: "Pending Applications", note: "waiting for a decision",
    },
    {
      bg: "#e9eefc", icoBg: "#6172f3", ico: <BadgeCheck size={19} />, wm: <BadgeCheck size={58} />, wmColor: "#3538cd",
      value: oldestDays == null ? "—" : oldestDays === 0 ? "Today" : `${oldestDays}d`, label: "Oldest Waiting", note: "time since the oldest application",
    },
  ];

  return (
    <>
      <div className="tx-head">
        <div className="txp-titlebox">
          <span className="txp-titleico"><BadgeCheck size={19} /></span>
          <div>
            <h2 className="txp-title">KYC Reviews</h2>
            <p className="txp-sub">Identity applications awaiting a decision — MZ runs the document check.</p>
          </div>
        </div>
        <div className="tx-headactions">
          <button type="button" className="usr-filterbtn" onClick={load}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>

      <div className="pg-statgrid2">
        {kycStats.map((c) => (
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

      <div className="adm-panel tx-tablepanel">
        <div className="prov-listhead">
          <div className="prov-listtitle"><BadgeCheck size={18} style={{ color: "#067647" }} /> Pending Applications</div>
          <span className="muted" style={{ fontSize: 12 }}>{apps.length} waiting</span>
        </div>
      {loading ? (
        <div className="adm-empty"><Spinner size={24} /></div>
      ) : apps.length === 0 ? (
        <div className="adm-empty">No pending KYC applications 🎉</div>
      ) : (
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr><th>Applicant</th><th>ID</th><th>Submitted</th><th>Review note</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {apps.map((a) => (
                <tr key={a.user_id}>
                  <td>
                    <b>{a.legal_name}</b>
                    <div className="muted" style={{ fontSize: 11 }}>{a.email}</div>
                    <div className="muted" style={{ fontSize: 11 }}>DOB {a.dob}</div>
                  </td>
                  <td>
                    {String(a.id_type).toUpperCase()} ({a.id_last4 ? `••••${a.id_last4}` : ""})
                    <div style={{ fontFamily: "monospace", fontSize: 11 }}>{a.id_number}</div>
                    {a.provider_status && <div className="muted" style={{ fontSize: 11 }}>MZ check: {a.provider_status}</div>}
                  </td>
                  <td>{fmtDate(a.created_at)}</td>
                  <td>
                    <input
                      className="input"
                      style={{ minWidth: 160 }}
                      placeholder="Optional note"
                      value={notes[a.user_id] || ""}
                      onChange={(e) => setNotes({ ...notes, [a.user_id]: e.target.value })}
                    />
                  </td>
                  <td>
                    <div className="adm-actions">
                      <button type="button" className="usr-addbtn" disabled={busyId === a.user_id} onClick={() => decide(a.user_id, "verified")}>
                        {busyId === a.user_id ? <Spinner size={13} /> : null} Verify
                      </button>
                      <button type="button" className="btn ghost adm-btn-sm" disabled={busyId === a.user_id} onClick={() => decide(a.user_id, "rejected")}>
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </div>
    </>
  );
}
