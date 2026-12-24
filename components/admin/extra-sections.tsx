"use client";

import { useEffect, useState } from "react";
import { Percent, Network, KeyRound, Eye, Coins } from "lucide-react";
import { formatNgn } from "@/lib/site";
import { api, fmtDate, LoadingBlock, Kpi, EmptyRow, type SectionProps } from "./shared";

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

  return (
    <>
      <div className="adm-grid">
        <Kpi icon={<Percent size={16} />} label="VTpass markup" value={`${summary.markupPercent}%`} />
        <Kpi icon={<Coins size={16} />} label="Purchase volume · 7d" value={reports ? formatNgn(reports.totals.purchaseVolumeNgn) : "—"} sub={reports ? `${reports.totals.purchaseCount} completed purchases` : undefined} />
      </div>

      <div className="adm-card">
        <h2>Price regulation</h2>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "end", marginTop: 6 }}>
          <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
            VTpass markup (%)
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
          <button type="button" className="btn adm-btn-sm" disabled={!canEdit || busy || !dirty} onClick={save}>
            {busy ? "Saving…" : "Save prices"}
          </button>
          {dirty && canEdit && <span className="muted" style={{ fontSize: 11 }}>Unsaved changes</span>}
          {!canEdit && <span className="muted" style={{ fontSize: 11 }}>Only Super Admin, Admin or Finance can change prices.</span>}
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
        <Kpi icon={<Network size={16} />} label="API resellers" value={t.apiUsers} />
        <Kpi icon={<KeyRound size={16} />} label="Active API keys" value={t.activeKeys} sub={`${t.totalKeys} issued in total`} />
        <Kpi icon={<Coins size={16} />} label="Reseller purchases · 30d" value={formatNgn(Number(t.purchaseVolume30dNgn || 0))} sub="completed purchase volume" />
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
