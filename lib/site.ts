// Single source of truth for branding — rename the site here (or via
// NEXT_PUBLIC_SITE_NAME) and every page updates. Placeholder brand is taken
// from the GitHub source project (Nova VTU); replace with your own name.
export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || "1PLUG";
export const SITE_TAGLINE =
  process.env.NEXT_PUBLIC_SITE_TAGLINE ||
  "Airtime, data, cable & electricity — delivered in seconds";

export function formatNgn(amount: number): string {
  return "₦" + amount.toLocaleString("en-NG", { maximumFractionDigits: 2, minimumFractionDigits: amount % 1 === 0 ? 0 : 2 });
}

export function isUuid(v: string | null | undefined): boolean {
  return !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
