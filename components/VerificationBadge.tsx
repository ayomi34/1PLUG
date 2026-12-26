"use client";

// Premium customer verification badge — inline SVG seal (no image assets).
// Levels: standard (green), premium (metallic gold), elite (black + gold).
// Only rendered for customers whose verification_status = "verified" with a
// non-"none" level — suspended/rejected/pending/unverified show nothing.

import { useId, useState } from "react";

export type VerificationLevel = "standard" | "premium" | "elite";
export type VerificationStatus = "unverified" | "pending" | "verified" | "rejected" | "suspended";

export const VERIFICATION_LEVEL_LABELS: Record<VerificationLevel, string> = {
  standard: "Standard Verified",
  premium: "Premium Verified",
  elite: "Elite Verified",
};

export const VERIFICATION_TOOLTIPS: Record<VerificationLevel, string> = {
  standard: "Standard Verified Account",
  premium: "Premium Verified Account",
  elite: "Elite Verified Account",
};

/**
 * Resolve what (if anything) to display. The profiles verification fields
 * are authoritative; the KYC status is only a fallback for rows that were
 * verified before this system shipped (they backfill to standard anyway).
 */
export function badgeLevelFor(
  verificationStatus: string | null | undefined,
  verificationLevel: string | null | undefined,
  kycStatus?: string | null
): VerificationLevel | null {
  if (verificationStatus === "verified") {
    return verificationLevel === "premium" || verificationLevel === "elite" || verificationLevel === "standard"
      ? verificationLevel
      : "standard";
  }
  if (!verificationStatus || verificationStatus === "unverified") {
    if (kycStatus === "verified") return "standard";
  }
  return null;
}

/** Effective display status — profile verification wins over legacy KYC. */
export function effectiveVerificationStatus(
  verificationStatus: string | null | undefined,
  kycStatus?: string | null
): VerificationStatus {
  if (verificationStatus && verificationStatus !== "unverified") {
    return verificationStatus as VerificationStatus;
  }
  if (kycStatus === "verified" || kycStatus === "pending" || kycStatus === "rejected") {
    return kycStatus;
  }
  return ((verificationStatus as VerificationStatus) || "unverified");
}

// 12-point scalloped seal outline (48×48 viewBox), generated once.
const SEAL_PATH = (() => {
  const cx = 24, cy = 24, points = 12, rOuter = 22.5, rInner = 20;
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join(" L")} Z`;
})();

const LEVEL_STYLE: Record<
  VerificationLevel,
  { stops: [string, string, string, string]; ring: string; check: string; ringWidth: number }
> = {
  standard: {
    stops: ["#2fae6e", "#0f7a4d", "#067647", "#12a05c"],
    ring: "#05603a",
    check: "#ffffff",
    ringWidth: 1.4,
  },
  premium: {
    stops: ["#f9e79a", "#e9b949", "#b8860b", "#f3d27a"],
    ring: "#9a7410",
    check: "#6b4a00",
    ringWidth: 1.4,
  },
  elite: {
    stops: ["#3a3a3a", "#111111", "#000000", "#262626"],
    ring: "#d4af37",
    check: "#e9b949",
    ringWidth: 1.8,
  },
};

export function VerificationBadge({
  level,
  size = 20,
  overlay = false,
  tooltip = true,
}: {
  level: VerificationLevel;
  size?: number;
  /** Position at the avatar's bottom-right corner (parent must be relative). */
  overlay?: boolean;
  tooltip?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gid = `vbg-${uid}`;
  const [showTip, setShowTip] = useState(false);
  const s = LEVEL_STYLE[level];
  const label = VERIFICATION_TOOLTIPS[level];

  return (
    <span
      className={`vb-wrap${overlay ? " vb-overlay" : ""}${showTip ? " vb-show" : ""}`}
      role="img"
      aria-label={label}
      title={tooltip ? label : undefined}
      onClick={(e) => {
        e.stopPropagation();
        setShowTip((v) => !v);
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        aria-hidden="true"
        focusable="false"
        style={{ display: "block", filter: "drop-shadow(0 1px 2px rgba(0,0,0,.25))" }}
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={s.stops[0]} />
            <stop offset="38%" stopColor={s.stops[1]} />
            <stop offset="72%" stopColor={s.stops[2]} />
            <stop offset="100%" stopColor={s.stops[3]} />
          </linearGradient>
        </defs>
        <path d={SEAL_PATH} fill={`url(#${gid})`} stroke={s.ring} strokeWidth={s.ringWidth} strokeLinejoin="round" />
        <circle cx="24" cy="24" r="16.5" fill="none" stroke={s.ring} strokeWidth="1.1" opacity="0.55" />
        <path
          d="M16.5 24.8 L21.6 29.9 L32 18.6"
          fill="none"
          stroke={s.check}
          strokeWidth="4.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {tooltip && (
        <span className="vb-tip" aria-hidden="true">
          {label}
        </span>
      )}
    </span>
  );
}
