"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard, Users, Receipt, Server, LifeBuoy, ShieldCheck,
  RefreshCw, Ban, Search, ChevronLeft, ChevronRight, Wallet, LogOut,
  Menu, Bell, Globe, Zap, Tag, CreditCard, Network, BarChart3, Settings,
  ArrowLeftRight, AlertTriangle, ArrowDownCircle, Landmark, X,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase";
import { formatNgn } from "@/lib/site";
import { Spinner } from "@/components/Loading";
import ErrorPopup from "@/components/ErrorPopup";
import { api, fmtDate, Pill, statusPill, Kpi, type SectionId, type SectionProps } from "@/components/admin/shared";
import {
  WalletsSection, ServicesSection, PricingSection, GatewaysSection, ResellersSection,
  ReportsSection, NotificationsSection, WebsiteSection, SecuritySection, SettingsSection,
} from "@/components/admin/extra-sections";

/* ------------------------------------------------------------------ page */

const VALID_TABS: SectionId[] = [
  "dashboard", "users", "wallets", "transactions", "services", "pricing", "providers",
  "gateways", "resellers", "reports", "notifications", "support", "website", "security", "settings",
];

const PAGE_META: Record<SectionId, { title: string; sub: string }> = {
  dashboard: { title: "Dashboard", sub: "Platform overview, provider health and quick actions" },
  users: { title: "User Management", sub: "Accounts, KYC status, bans and manual wallet adjustments" },
  wallets: { title: "Wallet Management", sub: "Liabilities, deposits, refunds and admin adjustments" },
  transactions: { title: "Transactions", sub: "Every wallet ledger entry — recheck or refund stuck purchases" },
  services: { title: "VTU Services", sub: "Airtime, data, cable, electricity, exam and ID services routing" },
  pricing: { title: "Pricing & Profit", sub: "Markup, NIN slip prices and MZ replenishment settings" },
  providers: { title: "API Providers", sub: "MZ Telecoms float, VTpass and the replenishment queue" },
  gateways: { title: "Payment Gateways", sub: "Paystack funding and PalmPay dedicated accounts" },
  resellers: { title: "Resellers & Agents", sub: "Developer API key holders and their activity" },
  reports: { title: "Reports & Analytics", sub: "Volume trends, service breakdowns and active users" },
  notifications: { title: "Notifications", sub: "System alerts that need your attention" },
  support: { title: "Customer Support", sub: "Support ticket inbox" },
  website: { title: "Website Management", sub: "Live flags, public pages and brand assets" },
  security: { title: "Security & Admins", sub: "Who can administer 1PLUG and which secrets are set" },
  settings: { title: "System Settings", sub: "Live server configuration and manual operations" },
};

export default function AdminPage() {
  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [tab, setTab] = useState<SectionId>("dashboard");
  const [usersSub, setUsersSub] = useState<"list" | "kyc">("list");
  const [focusUserId, setFocusUserId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [badges, setBadges] = useState({ kycPending: 0, ticketsOpen: 0, stuckPending: 0 });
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
          <p className="muted">
            This area is restricted to the 1PLUG administrator account
            {adminEmail ? ` (${adminEmail})` : ""}. If you manage this platform, sign in with the owner account.
          </p>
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
  const alertTotal = badges.kycPending + badges.ticketsOpen + badges.stuckPending;

  const navMain: { id: SectionId; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={17} /> },
    { id: "users", label: "User Management", icon: <Users size={17} />, badge: badges.kycPending || undefined },
    { id: "wallets", label: "Wallet Management", icon: <Wallet size={17} /> },
    { id: "transactions", label: "Transactions", icon: <ArrowLeftRight size={17} />, badge: badges.stuckPending || undefined },
    { id: "services", label: "VTU Services", icon: <Zap size={17} /> },
    { id: "pricing", label: "Pricing & Profit", icon: <Tag size={17} /> },
    { id: "providers", label: "API Providers", icon: <Server size={17} /> },
    { id: "gateways", label: "Payment Gateways", icon: <CreditCard size={17} /> },
    { id: "resellers", label: "Resellers & Agents", icon: <Network size={17} /> },
    { id: "reports", label: "Reports & Analytics", icon: <BarChart3 size={17} /> },
  ];
  const navMgmt: { id: SectionId; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "notifications", label: "Notifications", icon: <Bell size={17} />, badge: alertTotal || undefined },
    { id: "support", label: "Customer Support", icon: <LifeBuoy size={17} />, badge: badges.ticketsOpen || undefined },
    { id: "website", label: "Website Management", icon: <Globe size={17} /> },
    { id: "security", label: "Security & Admins", icon: <ShieldCheck size={17} /> },
    { id: "settings", label: "System Settings", icon: <Settings size={17} /> },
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
            <small>Admin Panel</small>
          </span>
          <button type="button" className="adm-hamb adm-brand-close" aria-label="Close menu" onClick={() => setSidebarOpen(false)}><X size={18} /></button>
        </div>

        <nav className="adm-nav">
          <div className="adm-nav-group">MAIN MENU</div>
          {navMain.map(navItem)}
          <div className="adm-nav-group">MANAGEMENT</div>
          {navMgmt.map(navItem)}
        </nav>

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
          <div className="adm-topbar-title">
            <h1>{PAGE_META[tab].title}</h1>
            <p>{PAGE_META[tab].sub}</p>
          </div>
          <div className="adm-topbar-actions">
            <button type="button" className="adm-icon-btn" aria-label="Notifications" onClick={() => go("notifications")}>
              <Bell size={18} />
              {alertTotal > 0 && <span className="adm-icon-dot">{alertTotal > 9 ? "9+" : alertTotal}</span>}
            </button>
            <span className="adm-top-admin">
              <span className="adm-avatar">{(adminEmail[0] || "?").toUpperCase()}</span>
              <span className="adm-top-admin-name">{adminEmail || "Admin"}</span>
            </span>
          </div>
        </header>

        <main className="adm-content">
          {error && <ErrorPopup message={error} onClose={() => setError(null)} />}
          {notice && <div className="adm-notice">{notice}</div>}

          {tab === "dashboard" && <Overview {...secProps} />}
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
          {tab === "wallets" && <WalletsSection {...secProps} />}
          {tab === "transactions" && <TransactionsSection {...secProps} />}
          {tab === "services" && <ServicesSection {...secProps} />}
          {tab === "pricing" && <PricingSection {...secProps} />}
          {tab === "providers" && <ProvidersSection {...secProps} />}
          {tab === "gateways" && <GatewaysSection {...secProps} />}
          {tab === "resellers" && <ResellersSection {...secProps} />}
          {tab === "reports" && <ReportsSection {...secProps} />}
          {tab === "notifications" && <NotificationsSection {...secProps} />}
          {tab === "support" && <SupportSection {...secProps} />}
          {tab === "website" && <WebsiteSection {...secProps} />}
          {tab === "security" && <SecuritySection {...secProps} />}
          {tab === "settings" && <SettingsSection {...secProps} />}
        </main>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- overview */

function Overview({ notify, fail, go }: SectionProps) {
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api("/api/admin/overview"));
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  useEffect(() => { load(); }, [load]);

  async function quick(action: "topups" | "recheck") {
    setBusy(true);
    try {
      if (action === "topups") {
        const r = await api("/api/admin/providers", { method: "POST", body: JSON.stringify({ action: "process_topups" }) });
        notify(`MZ top-up run complete: transferred ${formatNgn(r.run?.transferredAmount || 0)} (${r.run?.transferredCount || 0} transfers)`);
      } else {
        const r = await api("/api/admin/transactions", { method: "POST", body: JSON.stringify({ action: "recheck_all" }) });
        notify(`Recheck done: ${r.stats.checked} checked, ${r.stats.completed} completed, ${r.stats.failed} refunded`);
      }
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  if (!data)
    return (
      <div className="adm-empty">
        <Spinner size={26} /> <span style={{ marginLeft: 8 }}>Loading overview…</span>
      </div>
    );

  const s = data.stats;
  const p = data.providers;
  const psBal = p.paystackBalanceNgn ? p.paystackBalanceNgn["NGN"] : null;
  const showAlert = p.mzLowBalance || s.stuckPending > 0 || (s.kycPending || 0) > 0;

  return (
    <>
      {showAlert && (
        <div className="adm-alert warn">
          <AlertTriangle size={18} />
          <div style={{ flex: 1 }}>
            <b>Needs attention</b>
            <div className="muted" style={{ fontSize: 11 }}>
              {[
                p.mzLowBalance ? "MZ float is low" : null,
                s.stuckPending > 0 ? `${s.stuckPending} stuck transaction(s)` : null,
                (s.kycPending || 0) > 0 ? `${s.kycPending} KYC application(s) waiting` : null,
              ].filter(Boolean).join(" · ")}
            </div>
          </div>
          <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("notifications")}>Open alerts</button>
        </div>
      )}

      <div className="adm-grid">
        <Kpi icon={<Wallet size={16} />} label="Wallet liabilities" value={formatNgn(s.walletLiabilitiesNgn)} sub={`across ${s.userCount} wallets`} />
        <Kpi icon={<Receipt size={16} />} label="Purchases today" value={formatNgn(s.purchaseVolumeTodayNgn)} sub={`${s.completedToday} completed · ${s.failedToday} failed · ${s.txToday} total txs`} />
        <Kpi icon={<ArrowDownCircle size={16} />} label="Deposits today" value={formatNgn(s.depositVolumeTodayNgn)} sub="credited via Paystack + admin" />
        <Kpi icon={<AlertTriangle size={16} />} label="Stuck pending (>10 min)" value={s.stuckPending} sub={`MZ top-up queue: ${s.mzTopupPendingCount} · ${formatNgn(s.mzTopupPendingAmountNgn)}`} tone={s.stuckPending > 0 ? "bad" : undefined} />
        <Kpi icon={<Server size={16} />} label="MZ float balance" value={p.mzBalanceNgn == null ? "—" : formatNgn(p.mzBalanceNgn)} sub={p.mzLowBalance ? <Pill tone="bad">LOW — below {formatNgn(p.mzLowBalanceThresholdNgn)}</Pill> : <Pill tone="ok">healthy</Pill>} tone={p.mzLowBalance ? "bad" : undefined} />
        <Kpi icon={<Landmark size={16} />} label="Paystack settled balance" value={psBal == null ? "—" : formatNgn(psBal)} sub={p.paystackLive ? "live keys" : "not configured"} />
      </div>

      <div className="adm-two">
        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Provider health</h2>
          <dl className="adm-kv">
            <dt>VTpass</dt>
            <dd>{p.vtpassLive ? <Pill tone="ok">live</Pill> : <Pill tone="bad">not configured</Pill>}</dd>
            <dt>MZ Telecoms</dt>
            <dd>{p.mzConfigured ? <Pill tone="ok">live</Pill> : <Pill tone="mut">not configured</Pill>} · auto top-up {p.mzAutoTopup ? <Pill tone="ok">on</Pill> : <Pill tone="warn">off</Pill>} · min batch {formatNgn(p.mzTopupMinNgn || 0)}</dd>
            <dt>Paystack</dt>
            <dd>{p.paystackLive ? <><img src="/logos/paystack.png" alt="Paystack" style={{ width: 20, height: 20, objectFit: "contain", verticalAlign: -5, marginRight: 4 }} /><Pill tone="ok">live</Pill></> : <Pill tone="bad">not configured</Pill>}</dd>
            <dt>Price markup</dt>
            <dd>{p.markupPercent}% (env PRICE_MARKUP_PERCENT)</dd>
          </dl>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
            <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("providers")}><Server size={14} /> Providers</button>
            <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("gateways")}><CreditCard size={14} /> Gateways</button>
            <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("reports")}><BarChart3 size={14} /> Reports</button>
          </div>
        </div>

        <div className="adm-card" style={{ marginBottom: 0 }}>
          <h2>Quick actions</h2>
          <div className="adm-quickgrid">
            <button type="button" className="adm-quick" disabled={busy} onClick={() => quick("topups")}>
              {busy ? <Spinner size={16} /> : <RefreshCw size={16} />}
              <span><b>Process MZ top-ups</b><small>Move queued charges Paystack → MZ</small></span>
            </button>
            <button type="button" className="adm-quick" disabled={busy} onClick={() => quick("recheck")}>
              <RefreshCw size={16} />
              <span><b>Recheck stuck transactions</b><small>Requery pendings older than 10 min</small></span>
            </button>
            <button type="button" className="adm-quick" onClick={() => go("users", { kyc: true })}>
              <ShieldCheck size={16} />
              <span><b>Review KYC queue</b><small>{(s.kycPending || 0) > 0 ? `${s.kycPending} waiting` : "Nothing waiting"}</small></span>
            </button>
            <button type="button" className="adm-quick" onClick={() => go("support")}>
              <LifeBuoy size={16} />
              <span><b>Support inbox</b><small>{(s.ticketsOpen || 0) > 0 ? `${s.ticketsOpen} open ticket(s)` : "No open tickets"}</small></span>
            </button>
          </div>
        </div>
      </div>

      <div className="adm-card" style={{ marginTop: 18 }}>
        <div className="adm-row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Recent transactions</h2>
          <button type="button" className="btn ghost adm-btn-sm" onClick={() => go("transactions")}>View all</button>
        </div>
        <div className="adm-tablewrap" style={{ marginTop: 12 }}>
          <table className="adm-table">
            <thead>
              <tr><th>Reference</th><th>User</th><th>Type</th><th>Amount</th><th>Status</th><th>When</th></tr>
            </thead>
            <tbody>
              {(data.recent || []).map((t: any) => (
                <tr key={t.reference}>
                  <td style={{ fontFamily: "monospace", fontSize: 11 }}>{t.reference}</td>
                  <td>{t.email || t.user_id.slice(0, 8) + "…"}</td>
                  <td>{t.category || t.kind}</td>
                  <td>{t.kind === "deposit" || t.kind === "refund" ? "+" : "−"}{formatNgn(Number(t.amount))}</td>
                  <td>{statusPill(t.status)}</td>
                  <td>{fmtDate(t.created_at)}</td>
                </tr>
              ))}
              {(!data.recent || data.recent.length === 0) && (
                <tr><td colSpan={6} className="adm-empty">No transactions yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/* ----------------------------------------------------------------- users */

function UsersSection({ notify, fail, focusUserId }: SectionProps & { focusUserId?: string | null }) {
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [adjMode, setAdjMode] = useState<"credit" | "debit">("credit");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjNote, setAdjNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api(`/api/admin/users?q=${encodeURIComponent(appliedQ)}&page=${page}`);
      setUsers(r.users || []);
      setTotal(r.total || 0);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }, [appliedQ, page, fail]);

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

  async function toggleBan(banned: boolean) {
    if (!selectedId) return;
    if (!window.confirm(banned ? "Ban this user? They will be signed out everywhere." : "Unban this user?"))
      return;
    setBusy(true);
    try {
      await api(`/api/admin/users/${selectedId}`, { method: "POST", body: JSON.stringify({ action: banned ? "ban" : "unban" }) });
      notify(banned ? "User banned" : "User unbanned");
      await loadDetail(selectedId);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const pages = Math.max(1, Math.ceil(total / 25));
  const isBanned = !!detail?.auth?.bannedUntil && new Date(detail.auth.bannedUntil).getTime() > Date.now();

  return (
    <>
      <div className="adm-card">
        <h2>All users</h2>
        <form
          className="adm-row"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setAppliedQ(q.trim());
          }}
        >
          <input
            className="input adm-grow"
            placeholder="Search email, name, phone or user ID…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button type="submit" className="btn adm-btn-sm"><Search size={14} /> Search</button>
        </form>

        {loading ? (
          <div className="adm-empty"><Spinner size={24} /></div>
        ) : (
          <div className="adm-tablewrap" style={{ marginTop: 12 }}>
            <table className="adm-table">
              <thead>
                <tr><th>User</th><th>Phone</th><th>Balance</th><th>KYC</th><th>Joined</th><th></th></tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} style={selectedId === u.id ? { background: "#f2faf5" } : undefined}>
                    <td>
                      <b>{u.fullName || "—"}</b>
                      <div className="muted" style={{ fontSize: 11 }}>{u.email || u.id}</div>
                    </td>
                    <td>{u.phone || "—"}</td>
                    <td>{formatNgn(Number(u.balance || 0))}</td>
                    <td>{u.kycStatus ? statusPill(u.kycStatus) : <Pill tone="mut">none</Pill>}</td>
                    <td>{fmtDate(u.createdAt)}</td>
                    <td>
                      <button type="button" className="btn ghost adm-btn-sm" onClick={() => setSelectedId(u.id)}>
                        {selectedId === u.id ? "Viewing" : "View"}
                      </button>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr><td colSpan={6} className="adm-empty">No users found</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="adm-pager">
          <span>{total} users · page {page}/{pages}</span>
          <button type="button" className="btn ghost adm-btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={14} /></button>
          <button type="button" className="btn ghost adm-btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={14} /></button>
        </div>
      </div>

      {selectedId && (
        <div className="adm-card">
          <h2>User detail</h2>
          {!detail ? (
            <div className="adm-empty"><Spinner size={24} /></div>
          ) : (
            <>
              <dl className="adm-kv">
                <dt>Email</dt>
                <dd>{detail.auth?.email || detail.profile?.email || "—"}</dd>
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
              <p className="muted" style={{ fontSize: 11, marginTop: 8 }}>
                Every adjustment is recorded in the user&apos;s transaction history with your admin email. You cannot adjust your own wallet here.
              </p>

              <div className="adm-actions" style={{ marginTop: 6 }}>
                {isBanned ? (
                  <button type="button" className="btn ghost adm-btn-sm" disabled={busy} onClick={() => toggleBan(false)}>Unban user</button>
                ) : (
                  <button type="button" className="btn ghost adm-btn-sm" disabled={busy} onClick={() => toggleBan(true)}>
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
    </>
  );
}

/* ---------------------------------------------------------- transactions */

function TransactionsSection({ notify, fail }: { notify: (m: string) => void; fail: (e: any) => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyRef, setBusyRef] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (status) params.set("status", status);
      if (kind) params.set("kind", kind);
      if (appliedQ) params.set("q", appliedQ);
      const r = await api(`/api/admin/transactions?${params.toString()}`);
      setRows(r.transactions || []);
      setTotal(r.total || 0);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }, [page, status, kind, appliedQ, fail]);

  useEffect(() => { load(); }, [load]);

  async function act(reference: string, action: "recheck" | "refund") {
    if (action === "refund" && !window.confirm(`Refund ${reference}? The amount returns to the user's wallet immediately.`))
      return;
    setBusyRef(reference);
    try {
      const r = await api(`/api/admin/transactions/${encodeURIComponent(reference)}`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      notify(action === "refund" ? `${reference} refunded` : `${reference}: ${r.outcome}`);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusyRef(null);
    }
  }

  const pages = Math.max(1, Math.ceil(total / 25));

  return (
    <div className="adm-card">
      <h2>Transactions</h2>
      <div className="adm-row" style={{ marginBottom: 12 }}>
        <form
          className="adm-row adm-grow"
          onSubmit={(e) => { e.preventDefault(); setPage(1); setAppliedQ(q.trim()); }}
        >
          <input className="input adm-grow" placeholder="Search reference…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="submit" className="btn adm-btn-sm"><Search size={14} /> Search</button>
        </form>
        <select className="input" style={{ width: 150 }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          <option value="completed">Completed</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
        </select>
        <select className="input" style={{ width: 160 }} value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }}>
          <option value="">All types</option>
          <option value="deposit">Deposits</option>
          <option value="purchase">Purchases</option>
          <option value="refund">Refunds</option>
          <option value="admin_adjustment">Admin adjustments</option>
        </select>
      </div>

      {loading ? (
        <div className="adm-empty"><Spinner size={24} /></div>
      ) : (
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr><th>Reference</th><th>User</th><th>Type</th><th>Amount</th><th>Status</th><th>When</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.reference}>
                  <td style={{ fontFamily: "monospace", fontSize: 11 }}>{t.reference}</td>
                  <td>{t.email || t.user_id.slice(0, 8) + "…"}<div className="muted" style={{ fontSize: 11 }}>{t.description || ""}</div></td>
                  <td>{t.category || t.kind}</td>
                  <td>{t.kind === "deposit" || t.kind === "refund" ? "+" : "−"}{formatNgn(Number(t.amount))}</td>
                  <td>{statusPill(t.status)}{t.provider_status ? <div className="muted" style={{ fontSize: 11 }}>{t.provider_status}</div> : null}</td>
                  <td>{fmtDate(t.created_at)}</td>
                  <td>
                    {t.status === "pending" ? (
                      <div className="adm-actions">
                        <button type="button" className="btn ghost adm-btn-sm" disabled={busyRef === t.reference} onClick={() => act(t.reference, "recheck")}>
                          {busyRef === t.reference ? <Spinner size={13} /> : <RefreshCw size={13} />} Recheck
                        </button>
                        <button type="button" className="btn ghost adm-btn-sm" disabled={busyRef === t.reference} onClick={() => act(t.reference, "refund")}>
                          Refund
                        </button>
                      </div>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={7} className="adm-empty">No transactions match</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <div className="adm-pager">
        <span>{total} transactions · page {page}/{pages}</span>
        <button type="button" className="btn ghost adm-btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={14} /></button>
        <button type="button" className="btn ghost adm-btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={14} /></button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- providers */

function ProvidersSection({ notify, fail }: { notify: (m: string) => void; fail: (e: any) => void }) {
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api("/api/admin/providers"));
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

  if (!data)
    return (
      <div className="adm-empty">
        <Spinner size={26} /> <span style={{ marginLeft: 8 }}>Loading providers…</span>
      </div>
    );

  const p = data.providers;
  const psBal = p.paystackBalanceNgn ? p.paystackBalanceNgn["NGN"] : null;

  return (
    <>
      <div className="adm-grid">
        <div className="adm-stat">
          <div className="adm-stat-label">MZ Telecoms float</div>
          <div className="adm-stat-value">{p.mzBalanceNgn == null ? "—" : formatNgn(p.mzBalanceNgn)}</div>
          <div className="adm-stat-sub">
            {p.mzConfigured ? (p.mzLowBalance ? <Pill tone="bad">LOW — top up MZ</Pill> : <Pill tone="ok">healthy</Pill>) : <Pill tone="mut">not configured</Pill>}
          </div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-label">Paystack settled balance</div>
          <div className="adm-stat-value">{psBal == null ? "—" : formatNgn(psBal)}</div>
          <div className="adm-stat-sub">{p.paystackLive ? "live" : "not configured"} · source of MZ top-ups</div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-label">MZ auto top-up</div>
          <div className="adm-stat-value" style={{ fontSize: 16, paddingTop: 4 }}>
            {p.mzAutoTopup ? <Pill tone="ok">ON</Pill> : <Pill tone="warn">OFF</Pill>}
          </div>
          <div className="adm-stat-sub">per-purchase replenishment · min batch {formatNgn(p.mzTopupMinNgn || 0)} · alert below {formatNgn(p.mzLowBalanceThresholdNgn)}</div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-label">VTpass / markup</div>
          <div className="adm-stat-value" style={{ fontSize: 16, paddingTop: 4 }}>
            {p.vtpassLive ? <Pill tone="ok">VTpass live</Pill> : <Pill tone="bad">VTpass off</Pill>}
          </div>
          <div className="adm-stat-sub">markup {p.markupPercent}% (server env)</div>
        </div>
      </div>

      <div className="adm-card">
        <div className="adm-row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>MZ replenishment queue</h2>
          <div className="adm-actions">
            <button type="button" className="btn adm-btn-sm" disabled={busy} onClick={process}>
              {busy ? <Spinner size={14} /> : <RefreshCw size={14} />} Process now
            </button>
            <button type="button" className="btn ghost adm-btn-sm" onClick={load}><RefreshCw size={14} /> Refresh</button>
          </div>
        </div>
        <p className="muted" style={{ fontSize: 11, margin: "8px 0 12px" }}>
          After each completed MZ purchase, MZ&apos;s exact charge is queued here and transferred Paystack → MZ reserved account.
          Runs immediately after purchase; the 10-minute cron is the backstop.
        </p>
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
                  <td>{formatNgn(Number(t.amount_naira))}</td>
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

  return (
    <div className="adm-card">
      <h2>Support tickets</h2>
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
                    <button type="button" className="btn ghost adm-btn-sm" onClick={() => setSelectedId(t.id)}>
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
        <div style={{ marginTop: 18 }}>
          <h3>{selected.subject}</h3>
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
            <button type="button" className="btn adm-btn-sm" disabled={busy || !reply.trim()} onClick={() => send()}>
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

  return (
    <div className="adm-card">
      <h2>KYC verification queue</h2>
      <p className="muted" style={{ fontSize: 11, marginTop: -6 }}>
        Pending ID checks submitted from user profiles. Decided applications leave this queue.
      </p>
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
                      <button type="button" className="btn adm-btn-sm" disabled={busyId === a.user_id} onClick={() => decide(a.user_id, "verified")}>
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
  );
}
