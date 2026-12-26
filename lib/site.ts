// Single source of truth for branding — rename the site here (or via
// NEXT_PUBLIC_SITE_NAME) and every page updates. Placeholder brand is taken
// from the GitHub source project (Nova VTU); replace with your own name.
export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || "OnePlug";
export const SITE_TAGLINE =
  process.env.NEXT_PUBLIC_SITE_TAGLINE ||
  "Airtime, data, cable & electricity — delivered in seconds";

export function formatNgn(amount: number): string {
  return "₦" + amount.toLocaleString("en-NG", { maximumFractionDigits: 2, minimumFractionDigits: amount % 1 === 0 ? 0 : 2 });
}

export function isUuid(v: string | null | undefined): boolean {
  return !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

/** One home-page banner slide (full-image ad). link: "" = informational only. */
export interface HomeBanner {
  imageUrl: string;
  title: string;
  link: "" | "airtime" | "data" | "cable" | "electricity" | "exam" | "wallet";
}

export const HOME_BANNER_LINK_OPTIONS: { value: HomeBanner["link"]; label: string }[] = [
  { value: "", label: "No link (display only)" },
  { value: "airtime", label: "Buy Airtime" },
  { value: "data", label: "Buy Data" },
  { value: "cable", label: "Cable TV" },
  { value: "electricity", label: "Electricity" },
  { value: "exam", label: "Exam Pins" },
  { value: "wallet", label: "Wallet / Fund" },
];

/** Bundled defaults — used until an admin saves a custom list in the panel. */
export const DEFAULT_HOME_BANNERS: HomeBanner[] = [
  { imageUrl: "/banners/christmas.webp", title: "Merry Christmas and Happy New Year", link: "" },
  { imageUrl: "/banners/airtime.webp", title: "Instant airtime top-up on all networks", link: "airtime" },
  { imageUrl: "/banners/exam-pins.webp", title: "Buy education pins instantly — WAEC, NECO, JAMB & NABTEB", link: "exam" },
  { imageUrl: "/banners/data.webp", title: "Never run out of data — instant bundles", link: "data" },
  { imageUrl: "/banners/cable-shows.webp", title: "Never miss your favorite shows — cable TV on the go", link: "cable" },
  { imageUrl: "/banners/cable-renewal.webp", title: "Cable TV instant renewal", link: "cable" },
];
