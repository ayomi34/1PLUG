"use client";

import { supabaseBrowser } from "@/lib/supabase";
import { Spinner } from "@/components/Loading";

export type SectionId =
  | "dashboard"
  | "users"
  | "wallets"
  | "transactions"
  | "services"
  | "pricing"
  | "providers"
  | "gateways"
  | "resellers"
  | "reports"
  | "notifications"
  | "support"
  | "website"
  | "security"
  | "settings"
  | "email";

export interface SectionProps {
  notify: (m: string) => void;
  fail: (e: any) => void;
  go: (tab: SectionId, opts?: { kyc?: boolean; userId?: string }) => void;
}

export async function authHeaders(): Promise<Record<string, string>> {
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

export async function api(path: string, init?: RequestInit): Promise<any> {
  const headers = await authHeaders();
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...headers, ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "—";

export const fmtDay = (iso?: string | null) =>
  iso ? new Date(iso + (iso.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-NG", { month: "short", day: "numeric" }) : "—";

export function Pill({ tone, children }: { tone: "ok" | "warn" | "bad" | "mut"; children: React.ReactNode }) {
  return <span className={`adm-pill ${tone}`}>{children}</span>;
}

export function statusPill(status: string) {
  if (status === "completed" || status === "verified" || status === "responded" || status === "Enabled" || status === "enabled")
    return <Pill tone="ok">{status}</Pill>;
  if (status === "pending" || status === "open" || status === "Creating") return <Pill tone="warn">{status}</Pill>;
  if (status === "failed" || status === "rejected" || status === "Disabled" || status === "Deleted") return <Pill tone="bad">{status}</Pill>;
  return <Pill tone="mut">{status}</Pill>;
}

export function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="adm-empty">
      <Spinner size={26} /> <span style={{ marginLeft: 8 }}>{label}</span>
    </div>
  );
}

export function Kpi({
  icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "warn" | "bad";
}) {
  return (
    <div className={`adm-stat${tone ? ` adm-stat-${tone}` : ""}`}>
      <div className="adm-kpi-top">
        <span className="adm-kpi-ico">{icon}</span>
        <span className="adm-stat-label">{label}</span>
      </div>
      <div className="adm-stat-value">{value}</div>
      {sub ? <div className="adm-stat-sub">{sub}</div> : null}
    </div>
  );
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="adm-empty">
        {children}
      </td>
    </tr>
  );
}
