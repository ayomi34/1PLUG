"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard, Users, Receipt, Server, LifeBuoy, ShieldCheck,
  RefreshCw, Ban, Search, ChevronLeft, ChevronRight, Wallet, ArrowLeft, LogOut,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase";
import { formatNgn } from "@/lib/site";
import { Spinner } from "@/components/Loading";
import ErrorPopup from "@/components/ErrorPopup";

type Tab = "overview" | "users" | "transactions" | "providers" | "support" | "kyc";

async function authHeaders(): Promise<Record<string, string>> {
  const sb = supabaseBrowser();
  if (!sb) return {};
  let { data } = await sb.auth.getSession();
  let session = data.session;
  const expiresAt = session?.expires_at ? session.expires_at * 1000 : 0;
  if (!session || !expiresAt || expiresAt - Date.now() < 120_000) {
    const refreshed = await sb.auth.refreshSession().catch(() => null);
    if (refreshed?.data?.session) session = refreshed.data.session;
  }
  return session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {};
}

async function api(path: string, init?: RequestInit): Promise<any> {
  const headers = await authHeaders();
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...headers, ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "—";

function Pill({ tone, children }: { tone: "ok" | "warn" | "bad" | "mut"; children: React.ReactNode }) {
  return <span className={`adm-pill ${tone}`}>{children}</span>;
}

function statusPill(status: string) {
  if (status === "completed" || status === "verified" || status === "responded")
    return <Pill tone="ok">{status}</Pill>;
  if (status === "pending" || status === "open") return <Pill tone="warn">{status}</Pill>;
  if (status === "failed" || status === "rejected") return <Pill tone="bad">{status}</Pill>;
  return <Pill tone="mut">{status}</Pill>;
}

/* ------------------------------------------------------------------ page */

export default function AdminPage() {
  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 4000);
  }, []);
  const fail = useCallback((e: any) => setError(e?.message || "Something failed. Please try again."), []);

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

  async function logout() {
    const sb = supabaseBrowser();
    if (sb) await sb.auth.signOut().catch(() => {});
    window.location.href = "/login";
  }

  if (checking) {
    return (
      <div className="adm-shell" style={{ textAlign: "center", paddingTop: 90 }}>
        <Spinner size={34} />
        <p className="muted" style={{ marginTop: 12 }}>Checking admin access…</p>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="adm-shell">
        <div className="adm-card" style={{ textAlign: "center", padding: 40 }}>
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

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "overview", label: "Overview", icon: <LayoutDashboard size={16} /> },
    { id: "users", label: "Users", icon: <Users size={16} /> },
    { id: "transactions", label: "Transactions", icon: <Receipt size={16} /> },
    { id: "providers", label: "Providers & MZ", icon: <Server size={16} /> },
    { id: "support", label: "Support", icon: <LifeBuoy size={16} /> },
    { id: "kyc", label: "KYC Queue", icon: <ShieldCheck size={16} /> },
  ];

  return (
    <div className="adm-shell">
      {error && <ErrorPopup message={error} onClose={() => setError(null)} />}
      <div className="adm-head">
        <div>
          <h1>Admin Panel</h1>
          <p>Signed in as {adminEmail}</p>
        </div>
        <div className="adm-row">
          <a className="btn ghost adm-btn-sm" href="/dashboard"><ArrowLeft size={15} /> Dashboard</a>
          <button type="button" className="btn ghost adm-btn-sm" onClick={logout}><LogOut size={15} /> Log out</button>
        </div>
      </div>

      <div className="adm-tabs">
        {tabs.map((t) => (
          <button key={t.id} type="button" className={`adm-tab${tab === t.id ? " active" : ""}`} onClick={() => setTab(t.id)}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {notice && <div className="adm-notice">{notice}</div>}

      {tab === "overview" && <Overview notify={notify} fail={fail} />}
      {tab === "users" && <UsersSection notify={notify} fail={fail} />}
      {tab === "transactions" && <TransactionsSection notify={notify} fail={fail} />}
      {tab === "providers" && <ProvidersSection notify={notify} fail={fail} />}
      {tab === "support" && <SupportSection notify={notify} fail={fail} />}
      {tab === "kyc" && <KycSection notify={notify} fail={fail} />}
    </div>
  );
}

/* -------------------------------------------------------------- overview */

function Overview({ notify, fail }: { notify: (m: string) => void; fail: (e: any) => void }) {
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

  return (
    <>
      <div className="adm-grid">
        <div className="adm-stat">
          <div className="adm-stat-label">Wallet liabilities</div>
          <div className="adm-stat-value">{formatNgn(s.walletLiabilitiesNgn)}</div>
          <div className="adm-stat-sub">across {s.userCount} wallets</div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-label">Purchases today</div>
          <div className="adm-stat-value">{formatNgn(s.purchaseVolumeTodayNgn)}</div>
          <div className="adm-stat-sub">{s.completedToday} completed · {s.failedToday} failed · {s.txToday} total txs</div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-label">Deposits today</div>
          <div className="adm-stat-value">{formatNgn(s.depositVolumeTodayNgn)}</div>
          <div className="adm-stat-sub">credited via Paystack + admin</div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-label">Stuck pending (&gt;10 min)</div>
          <div className="adm-stat-value">{s.stuckPending}</div>
          <div className="adm-stat-sub">MZ top-up queue: {s.mzTopupPendingCount} · {formatNgn(s.mzTopupPendingAmountNgn)}</div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-label">MZ float balance</div>
          <div className="adm-stat-value">{p.mzBalanceNgn == null ? "—" : formatNgn(p.mzBalanceNgn)}</div>
          <div className="adm-stat-sub">
            {p.mzLowBalance ? <Pill tone="bad">LOW — below {formatNgn(p.mzLowBalanceThresholdNgn)}</Pill> : <Pill tone="ok">healthy</Pill>}
          </div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-label">Paystack settled balance</div>
          <div className="adm-stat-value">{psBal == null ? "—" : formatNgn(psBal)}</div>
          <div className="adm-stat-sub">{p.paystackLive ? "live keys" : "not configured"}</div>
        </div>
      </div>

      <div className="adm-card">
        <h2>Provider health</h2>
        <dl className="adm-kv">
          <dt>VTpass</dt>
          <dd>{p.vtpassLive ? <Pill tone="ok">live</Pill> : <Pill tone="bad">not configured</Pill>}</dd>
          <dt>MZ Telecoms</dt>
          <dd>{p.mzConfigured ? <Pill tone="ok">live</Pill> : <Pill tone="mut">not configured</Pill>} · auto top-up {p.mzAutoTopup ? <Pill tone="ok">on</Pill> : <Pill tone="warn">off</Pill>} · min batch {formatNgn(p.mzTopupMinNgn || 0)}</dd>
          <dt>Paystack</dt>
          <dd>{p.paystackLive ? <Pill tone="ok">live</Pill> : <Pill tone="bad">not configured</Pill>}</dd>
          <dt>Price markup</dt>
          <dd>{p.markupPercent}% (env PRICE_MARKUP_PERCENT)</dd>
        </dl>
        <div className="adm-actions" style={{ marginTop: 14 }}>
          <button type="button" className="btn adm-btn-sm" disabled={busy} onClick={() => quick("topups")}>
            {busy ? <Spinner size={14} /> : <RefreshCw size={14} />} Process MZ top-ups now
          </button>
          <button type="button" className="btn ghost adm-btn-sm" disabled={busy} onClick={() => quick("recheck")}>
            <RefreshCw size={14} /> Recheck stuck transactions
          </button>
          <button type="button" className="btn ghost adm-btn-sm" onClick={load}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      <div className="adm-card">
        <h2>Recent transactions</h2>
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead>
              <tr><th>Reference</th><th>User</th><th>Type</th><th>Amount</th><th>Status</th><th>When</th></tr>
            </thead>
            <tbody>
              {(data.recent || []).map((t: any) => (
                <tr key={t.reference}>
                  <td style={{ fontFamily: "monospace", fontSize: 12.5 }}>{t.reference}</td>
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

function UsersSection({ notify, fail }: { notify: (m: string) => void; fail: (e: any) => void }) {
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
        <h2>Users</h2>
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
                <tr><th>User</th><th>Phone</th><th>Balance</th><th>Joined</th><th></th></tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} style={selectedId === u.id ? { background: "#f2faf5" } : undefined}>
                    <td>
                      <b>{u.fullName || "—"}</b>
                      <div className="muted" style={{ fontSize: 12.5 }}>{u.email || u.id}</div>
                    </td>
                    <td>{u.phone || "—"}</td>
                    <td>{formatNgn(Number(u.balance || 0))}</td>
                    <td>{fmtDate(u.createdAt)}</td>
                    <td>
                      <button type="button" className="btn ghost adm-btn-sm" onClick={() => setSelectedId(u.id)}>
                        {selectedId === u.id ? "Viewing" : "View"}
                      </button>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr><td colSpan={5} className="adm-empty">No users found</td></tr>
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
              <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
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
                        <td style={{ fontFamily: "monospace", fontSize: 12.5 }}>{t.reference}</td>
                        <td>{t.category || t.kind}<div className="muted" style={{ fontSize: 12 }}>{t.description || ""}</div></td>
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
                  <td style={{ fontFamily: "monospace", fontSize: 12.5 }}>{t.reference}</td>
                  <td>{t.email || t.user_id.slice(0, 8) + "…"}<div className="muted" style={{ fontSize: 12 }}>{t.description || ""}</div></td>
                  <td>{t.category || t.kind}</td>
                  <td>{t.kind === "deposit" || t.kind === "refund" ? "+" : "−"}{formatNgn(Number(t.amount))}</td>
                  <td>{statusPill(t.status)}{t.provider_status ? <div className="muted" style={{ fontSize: 12 }}>{t.provider_status}</div> : null}</td>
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
          <div className="adm-stat-value" style={{ fontSize: 18, paddingTop: 4 }}>
            {p.mzAutoTopup ? <Pill tone="ok">ON</Pill> : <Pill tone="warn">OFF</Pill>}
          </div>
          <div className="adm-stat-sub">per-purchase replenishment · min batch {formatNgn(p.mzTopupMinNgn || 0)} · alert below {formatNgn(p.mzLowBalanceThresholdNgn)}</div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-label">VTpass / markup</div>
          <div className="adm-stat-value" style={{ fontSize: 18, paddingTop: 4 }}>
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
        <p className="muted" style={{ fontSize: 13, margin: "8px 0 12px" }}>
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
                  <td style={{ fontFamily: "monospace", fontSize: 12.5 }}>{t.reference}</td>
                  <td style={{ fontFamily: "monospace", fontSize: 12.5 }}>{t.purchase_reference}</td>
                  <td>{formatNgn(Number(t.amount_naira))}</td>
                  <td>{statusPill(t.status === "transferred" ? "completed" : t.status)}</td>
                  <td>{t.attempts}</td>
                  <td className="muted" style={{ fontSize: 12.5 }}>{t.last_error || "—"}</td>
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
                  <td><b>{t.subject}</b><div className="muted" style={{ fontSize: 12.5 }}>{(t.message || "").slice(0, 80)}…</div></td>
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
      <p className="muted" style={{ fontSize: 13, marginTop: -6 }}>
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
                    <div className="muted" style={{ fontSize: 12.5 }}>{a.email}</div>
                    <div className="muted" style={{ fontSize: 12.5 }}>DOB {a.dob}</div>
                  </td>
                  <td>
                    {String(a.id_type).toUpperCase()} ({a.id_last4 ? `••••${a.id_last4}` : ""})
                    <div style={{ fontFamily: "monospace", fontSize: 12.5 }}>{a.id_number}</div>
                    {a.provider_status && <div className="muted" style={{ fontSize: 12.5 }}>MZ check: {a.provider_status}</div>}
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
