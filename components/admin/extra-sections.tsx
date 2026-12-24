"use client";

import { useEffect, useState } from "react";
import { Percent, Network, KeyRound, Eye, Coins } from "lucide-react";
import { formatNgn } from "@/lib/site";
import { api, fmtDate, LoadingBlock, Kpi, EmptyRow, type SectionProps } from "./shared";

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
        <Kpi icon={<Percent size={16} />} label="VTpass markup" value={`${p.markupPercent}%`} />
        <Kpi icon={<Coins size={16} />} label="Purchase volume · 7d" value={reports ? formatNgn(reports.totals.purchaseVolumeNgn) : "—"} sub={reports ? `${reports.totals.purchaseCount} completed purchases` : undefined} />
      </div>

      <div className="adm-card">
          <h2>NIN slip sell prices</h2>
          <div className="adm-tablewrap">
            <table className="adm-table adm-table-compact">
              <thead><tr><th>Slip type</th><th>Sell price</th><th>Default</th></tr></thead>
              <tbody>
                {(data.slipPrices || []).map((s: any) => (
                  <tr key={s.value}>
                    <td>{s.label}</td>
                    <td><b>{formatNgn(Number(s.sellPriceNgn))}</b></td>
                    <td className="muted">{s.sellPriceNgn !== s.defaultPriceNgn ? formatNgn(Number(s.defaultPriceNgn)) : "—"}</td>
                  </tr>
                ))}
                {(data.slipPrices || []).length === 0 && <EmptyRow colSpan={3}>No slip pricing configured</EmptyRow>}
              </tbody>
            </table>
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
