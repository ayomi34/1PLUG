import type { CSSProperties } from "react";
import { SITE_NAME } from "@/lib/site";

/** Animated arc spinner that inherits the current text colour. */
export function Spinner({
  size = 16,
  className = "",
  style,
}: {
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={`nv-spinner ${className}`}
      style={{ width: size, height: size, ...style }}
    />
  );
}

/** Three bouncing dots used after loading labels. */
export function LoadingDots() {
  return (
    <span className="nv-dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

/** Inline loading row: spinner + label + animated dots (used inside sheets/cards). */
export function LoadingRow({
  label,
  compact = false,
}: {
  label: string;
  compact?: boolean;
}) {
  return (
    <div
      className="nv-loading-row"
      role="status"
      style={compact ? { padding: "6px 2px", fontSize: ".8rem" } : undefined}
    >
      <Spinner size={compact ? 14 : 16} />
      <span>{label}</span>
      <LoadingDots />
    </div>
  );
}

/** Shimmering skeleton block. */
export function Skeleton({
  width = "100%",
  height = 16,
  radius = 12,
  className = "",
  style,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={`nv-skeleton ${className}`}
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}

/** Skeleton rows that mimic data/cable plan rows while plans are fetched. */
export function PlanSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading plans">
      {Array.from({ length: rows }).map((_, i) => (
        <div className="nv-sk-planrow" key={i}>
          <Skeleton width="42%" height={16} />
          <Skeleton width={64} height={16} />
        </div>
      ))}
    </div>
  );
}

/** Skeleton transaction rows. */
export function TxSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading transactions">
      {Array.from({ length: rows }).map((_, i) => (
        <div className="nv-sk-row" key={i}>
          <Skeleton width={42} height={42} radius="50%" />
          <div style={{ flex: 1, display: "grid", gap: 8 }}>
            <Skeleton width="55%" height={14} />
            <Skeleton width="35%" height={12} />
          </div>
          <Skeleton width={58} height={16} />
        </div>
      ))}
    </div>
  );
}

/** Full dashboard-shaped skeleton shown while the session/wallet loads. */
export function DashboardSkeleton() {
  return (
    <div className="app-page">
      <div className="app-col">
        <div className="nv-sk-appbar">
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <Skeleton width={44} height={44} radius="50%" />
            <Skeleton width={130} height={20} radius={8} />
          </div>
          <Skeleton width={230} height={38} radius={10} className="nv-sk-hide-sm" />
          <Skeleton width={38} height={38} radius="50%" />
        </div>

        <Skeleton width={64} height={15} />
        <div style={{ marginTop: 8 }}>
          <Skeleton width={180} height={30} />
        </div>

        <div className="nv-sk-wallet nv-skeleton green" role="status" aria-label="Loading your dashboard">
          <span className="nv-sk-line" style={{ width: "32%", height: 13 }} />
          <span className="nv-sk-line" style={{ width: "52%", height: 27, marginTop: 11 }} />
          <span className="nv-sk-line" style={{ width: "24%", height: 12, marginTop: 11 }} />
        </div>

        <div style={{ marginTop: 22, marginBottom: 12 }}>
          <Skeleton width={120} height={18} />
        </div>
        <div className="qa-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <div className="qa-tile" key={i} style={{ cursor: "default" }}>
              <Skeleton width={44} height={44} radius={14} />
              <Skeleton width={58} height={13} />
            </div>
          ))}
        </div>

        <div style={{ marginTop: 18 }}>
          <Skeleton width="100%" height={92} radius={20} />
        </div>

        <div style={{ marginTop: 24, marginBottom: 6 }}>
          <Skeleton width={170} height={18} />
        </div>
        <TxSkeleton rows={3} />
      </div>
    </div>
  );
}

/** Centered branded page loader: pulsing logo, indeterminate bar, animated label. */
export function PageLoader({ label = "Loading" }: { label?: string }) {
  const base = SITE_NAME;
  return (
    <div className="nv-page-loader">
      <div className="nv-page-loader-inner">
        <div className="nv-loader-brand">
          <img src="/branding/logo-green.png" alt="OnePlug" style={{ height: 38, width: "auto", display: "block" }} />
        </div>
        <div className="nv-loadbar" aria-hidden="true" />
        <div className="nv-loader-label" role="status">
          <span>{label}</span>
          <LoadingDots />
        </div>
      </div>
    </div>
  );
}
