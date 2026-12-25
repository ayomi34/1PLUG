"use client";

import { useEffect, useState } from "react";
import { Percent, Network, KeyRound, Eye, Coins, Tag, FileText, Activity } from "lucide-react";
import { formatNgn } from "@/lib/site";
import { api, fmtDate, LoadingBlock, EmptyRow, type SectionProps } from "./shared";

export function PricingSection({ notify, fail }: SectionProps) {
  const [summary, setSummary] = useState<any>(null);
  const [reports, setReports] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [markup, setMarkup] = useState("");
  const [draftSlips, setDraftSlips] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const applySummary = (sm: any) => {
    setSummary(sm);
    setMarkup(String(sm.markupPercent ?? 0));
    const d: Record<string, string> = {};
    for (const x of sm.slipPrices || []) d[x.value] = String(x.sellPriceNgn);
    setDraftSlips(d);
  };

  useEffect(() => {
    (async () => {
      try {
        const [pr, r] = await Promise.all([api("/api/admin/pricing"), api("/api/admin/reports?days=7")]);
        applySummary(pr);
        setReports(r);
      } catch (e) {
        fail(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [fail]);

  if (loading || !summary) return <LoadingBlock label="Loading pricing…" />;

  const canEdit = !!summary.canEdit;
  const slips: any[] = summary.slipPrices || [];
  const dirty =
    Number(markup) !== Number(summary.markupPercent) ||
    slips.some((x) => Number(draftSlips[x.value]) !== Number(x.sellPriceNgn));

  async function save() {
    const slipPrices: Record<string, number> = {};
    for (const x of slips) slipPrices[x.value] = Number(draftSlips[x.value]);
    setBusy(true);
    try {
      const r = await api("/api/admin/pricing", {
        method: "POST",
        body: JSON.stringify({ markupPercent: Number(markup), slipPrices }),
      });
      applySummary(r);
      notify("Prices saved — live now");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const sourceLabel = (src: string) => (src === "panel" ? "Panel" : src === "env" ? "Env" : "Default");

  const avgSlip = slips.length ? slips.reduce((s, x) => s + Number(x.sellPriceNgn || 0), 0) / slips.length : null;
  const statCards = [
    {
      bg: "#e9f8ef", icoBg: "#12b76a", ico: <Percent size={19} />, wm: <Percent size={58} />, wmColor: "#067647",
      value: `${summary.markupPercent}%`, label: "Platform Markup", note: `${sourceLabel(summary.markupSource)} · all VTU sales`,
    },
    {
      bg: "#e9eefc", icoBg: "#6172f3", ico: <Coins size={19} />, wm: <Coins size={58} />, wmColor: "#3538cd",
      value: reports ? formatNgn(reports.totals.purchaseVolumeNgn) : "—", label: "Purchase Volume · 7d",
      note: reports ? `${reports.totals.purchaseCount} completed purchases` : "last 7 days",
    },
    {
      bg: "#fff3e0", icoBg: "#f79009", ico: <FileText size={19} />, wm: <FileText size={58} />, wmColor: "#b54708",
      value: String(slips.length), label: "Slip Products", note: "NIN slip types priced",
    },
    {
      bg: "#f4e9fd", icoBg: "#6941c6", ico: <Tag size={19} />, wm: <Tag size={58} />, wmColor: "#6941c6",
      value: avgSlip == null ? "—" : formatNgn(Math.round(avgSlip)), label: "Avg Slip Sell Price", note: "across slip types",
    },
  ];

  return (
    <>
      <div className="tx-head">
        <div className="txp-titlebox">
          <span className="txp-titleico"><Tag size={19} /></span>
          <div>
            <h2 className="txp-title">Pricing &amp; Profit</h2>
            <p className="txp-sub">Platform markup and sell prices — saves apply to every purchase instantly.</p>
          </div>
        </div>
        <div className="tx-headactions">
          {dirty && canEdit && <span className="muted" style={{ fontSize: 12 }}>Unsaved changes</span>}
          <button type="button" className="usr-addbtn" disabled={!canEdit || busy || !dirty} onClick={save}>
            {busy ? "Saving…" : "Save prices"}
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
              <div className="tx-trendnote">{c.note}</div>
            </div>
            <span className="tx-statwm" style={{ color: c.wmColor }}>{c.wm}</span>
          </div>
        ))}
      </div>

      <div className="adm-card">
        <h2 className="pg-cardtitle"><Tag size={16} /> Price regulation</h2>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "end", marginTop: 6 }}>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            Platform markup (%)
            <input
              className="input"
              type="number"
              min={0}
              max={200}
              step="0.5"
              value={markup}
              disabled={!canEdit}
              onChange={(e) => setMarkup(e.target.value)}
              style={{ width: 140 }}
            />
          </label>
          <span className="muted" style={{ fontSize: 11, paddingBottom: 9 }}>
            {summary.markupSource === "panel" ? "Set in panel" : summary.markupSource === "env" ? "From server env" : "Default 0%"}
          </span>
        </div>

        <div className="adm-tablewrap" style={{ marginTop: 16 }}>
          <table className="adm-table adm-table-compact">
            <thead><tr><th>Slip type</th><th>Sell price (₦)</th><th>Default</th><th>Source</th></tr></thead>
            <tbody>
              {slips.map((x) => (
                <tr key={x.value}>
                  <td>{x.label}</td>
                  <td>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      step="1"
                      value={draftSlips[x.value] ?? ""}
                      disabled={!canEdit}
                      onChange={(e) => setDraftSlips((d) => ({ ...d, [x.value]: e.target.value }))}
                      style={{ width: 120 }}
                      aria-label={`${x.label} sell price`}
                    />
                  </td>
                  <td className="muted">{formatNgn(Number(x.defaultPriceNgn))}</td>
                  <td className="muted">{sourceLabel(x.source)}</td>
                </tr>
              ))}
              {slips.length === 0 && <EmptyRow colSpan={4}>No slip pricing configured</EmptyRow>}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
          {!canEdit && <span className="muted" style={{ fontSize: 11 }}>Only Super Admin, Admin or Finance can change prices.</span>}
          {canEdit && <span className="muted" style={{ fontSize: 11 }}>Use “Save prices” above to apply markup and slip price changes.</span>}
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

  const activeThisMonth = (data.resellers || []).filter((r: any) => Number(r.txCount30d || 0) > 0).length;
  const statCards = [
    {
      bg: "#e9f8ef", icoBg: "#12b76a", ico: <Network size={19} />, wm: <Network size={58} />, wmColor: "#067647",
      value: String(t.apiUsers), label: "API Resellers", note: "key holders on the platform",
    },
    {
      bg: "#e9eefc", icoBg: "#6172f3", ico: <KeyRound size={19} />, wm: <KeyRound size={58} />, wmColor: "#3538cd",
      value: String(t.activeKeys), label: "Active API Keys", note: `${t.totalKeys} issued in total`,
    },
    {
      bg: "#e3f6f0", icoBg: "#067647", ico: <Coins size={19} />, wm: <Coins size={58} />, wmColor: "#067647",
      value: formatNgn(Number(t.purchaseVolume30dNgn || 0)), label: "Reseller Purchases · 30d", note: "completed purchase volume",
    },
    {
      bg: "#fff3e0", icoBg: "#f79009", ico: <Activity size={19} />, wm: <Activity size={58} />, wmColor: "#b54708",
      value: String(activeThisMonth), label: "Active This Month", note: "resellers with purchases in 30d",
    },
  ];

  return (
    <>
      <div className="tx-head">
        <div className="txp-titlebox">
          <span className="txp-titleico"><Network size={19} /></span>
          <div>
            <h2 className="txp-title">Resellers &amp; Agents</h2>
            <p className="txp-sub">API key holders reselling VTU services — wallets, keys and activity.</p>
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
              <div className="tx-trendnote">{c.note}</div>
            </div>
            <span className="tx-statwm" style={{ color: c.wmColor }}>{c.wm}</span>
          </div>
        ))}
      </div>

      <div className="adm-panel tx-tablepanel">
        <div className="prov-listhead">
          <div className="prov-listtitle"><Network size={18} style={{ color: "#067647" }} /> Resellers &amp; agents (API key holders)</div>
        </div>
        <div className="adm-tablewrap">
          <table className="adm-table">
            <thead><tr><th>Reseller</th><th>Wallet</th><th>API keys</th><th>Scopes</th><th>Last used</th><th>Activity · 30d</th><th>Action</th></tr></thead>
            <tbody>
              {(data.resellers || []).map((r: any) => (
                <tr key={r.userId}>
                  <td><b>{r.fullName || "—"}</b><div className="muted" style={{ fontSize: 11 }}>{r.email || r.userId}</div><div className="muted" style={{ fontSize: 11 }}>{r.phone || ""}</div></td>
                  <td>{formatNgn(Number(r.balanceNgn || 0))}</td>
                  <td>{r.activeKeys} active{r.totalKeys !== r.activeKeys ? ` / ${r.totalKeys}` : ""}</td>
                  <td>{(r.scopes || []).length ? (r.scopes as string[]).join(", ") : "—"}</td>
                  <td>{fmtDate(r.lastUsedAt)}</td>
                  <td>{r.txCount30d} txs<div className="muted" style={{ fontSize: 11 }}>{formatNgn(Number(r.purchaseVolume30dNgn || 0))} purchases</div></td>
                  <td><button type="button" className="usr-filterbtn" onClick={() => go("users", { userId: r.userId })}><Eye size={13} /> View</button></td>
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
