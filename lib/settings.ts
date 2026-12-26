// SERVER ONLY — platform settings store (app_settings table, JSON text values).
//
// Keys:
//   vtu_services      service/provider ON-OFF switches enforced in /api/vtpass/pay
//   gateways          Paystack/PalmPay switches + primary selection
//   platform         maintenance, limits, automation, notification prefs
//   security          IP protection toggle + legacy allowlist for admin APIs
//                     ({ipProtectionEnabled, ipAllowlist[]}; the managed
//                     whitelist rows live in admin_ip_whitelist — see
//                     lib/admin-ip.ts. A legacy non-empty list with no
//                     explicit toggle counts as protection ON, preserving
//                     the pre-DB behaviour.)
//   admin_accounts    RBAC roster [{email, role, disabled}] (env allowlist = super_admin fallback)
//   website_draft     unpublished homepage/CMS edits
//   website_published live homepage content (landing + SEO + legal + FAQs)
//   website_faqs      published FAQ list (falls back to code defaults when empty)
//   pricing           VTpass markup % + NIN slip sell prices (panel overrides)
//
// Every write from the admin panel goes through POST /api/admin/settings,
// which sanitizes and writes an audit row (writeAudit below).

import { supabaseAdmin } from "./supabase";
import { DEFAULT_HOME_BANNERS, type HomeBanner } from "./site";

export const SETTING_KEYS = [
  "vtu_services",
  "gateways",
  "platform",
  "security",
  "admin_accounts",
  "website_draft",
  "website_published",
  "website_faqs",
  "pricing",
  "home_banners",
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

const NETWORKS = ["mtn", "airtel", "glo", "9mobile"] as const;
const on = (keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, true]));

export const DEFAULT_SERVICES = {
  enabled: true, // master switch for VTU vending (volumes/tests aside)
  providers: { mz: true, smeplug: true, vtpass: false }, // VTpass retired; field kept for DB compat
  airtime: { enabled: true, networks: on(NETWORKS) },
  data: { enabled: true, networks: on(NETWORKS) },
  cable: { enabled: true, providers: on(["dstv", "gotv", "startimes"]) },
  electricity: {
    enabled: true,
    discos: on(["ibedc", "ikedc", "ekedc", "aedc", "bedc", "phed", "kaedco", "kedco", "eedc", "jedc", "aba"]),
  },
  exam: { enabled: true, products: on(["waec", "neco", "jamb", "nabteb"]) },
  id_slip: { enabled: true },
};

export const DEFAULT_GATEWAYS = {
  paystack: { enabled: true, primary: true },
  palmpay: { enabled: true, primary: false },
};

export const DEFAULT_PLATFORM = {
  maintenanceMode: false,
  maintenanceMessage: "Maintenance in progress. Please try again shortly.",
  currency: "NGN",
  timezone: "Africa/Lagos",
  siteName: "OnePlug",
  minFundingNgn: 100,
  maxFundingNgn: 0, // 0 = no extra cap beyond Paystack's own
  minPurchaseNgn: 50,
  maxPurchaseNgn: 0, // 0 = fall back to MAX_TX_AMOUNT_NGN env
  autoRecheck: true,
  notifications: { mzLow: true, stuck: true, kyc: true, tickets: true, topups: true },
};

export const DEFAULT_SECURITY = { ipAllowlist: [] as string[], ipProtectionEnabled: false };

/** Panel price regulation: null markup = fall back to PRICE_MARKUP_PERCENT env. */
export interface PricingSettings {
  markupPercent: number | null;
  slipPrices: Record<string, number>;
}
export const DEFAULT_PRICING: PricingSettings = { markupPercent: null, slipPrices: {} };

export interface WebsiteContent {
  heroTitle: string;
  heroSubtitle: string;
  heroButton: string;
  announcement: { enabled: boolean; text: string };
  promo: { enabled: boolean; imageUrl: string; linkUrl: string };
  logoUrl: string;
  brandColor: string;
  homeSections: { airtimeData: boolean; bills: boolean; wallet: boolean; pin: boolean; future: boolean; api: boolean; trust: boolean };
  navLinks: { label: string; href: string; visible: boolean }[];
  contact: { whatsapp: string; email: string; communityUrl: string };
  socials: { twitter: string; instagram: string; facebook: string; telegram: string; linkedin: string };
  seo: { title: string; description: string };
  legal: { termsText: string; privacyText: string };
}

export const DEFAULT_WEBSITE: WebsiteContent = {
  heroTitle: "Recharge made\neasy for\neveryone.",
  heroSubtitle: "Airtime, data and bills. Delivered in seconds.",
  heroButton: "Get Started",
  announcement: { enabled: false, text: "" },
  promo: { enabled: false, imageUrl: "", linkUrl: "" },
  logoUrl: "",
  brandColor: "",
  homeSections: { airtimeData: true, bills: true, wallet: true, pin: true, future: true, api: true, trust: true },
  navLinks: [],
  contact: { whatsapp: "", email: "", communityUrl: "" },
  socials: { twitter: "", instagram: "", facebook: "", telegram: "", linkedin: "" },
  seo: { title: "", description: "" },
  legal: { termsText: "", privacyText: "" },
};

/* ------------------------------------------------------------- read/write */

const cache = new Map<string, { value: any; at: number }>();
const CACHE_MS = 15_000;

function parseValue(raw: string | null | undefined): any {
  if (raw == null || raw === "") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export async function getRawSetting(key: string): Promise<any> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const admin = supabaseAdmin();
  if (!admin) return null;
  try {
    const { data } = await admin.from("app_settings").select("value").eq("key", key).maybeSingle();
    const value = parseValue(data?.value);
    cache.set(key, { value, at: Date.now() });
    return value;
  } catch {
    return null;
  }
}

export async function setRawSetting(key: string, value: any): Promise<boolean> {
  const admin = supabaseAdmin();
  if (!admin) return false;
  const { error } = await admin
    .from("app_settings")
    .upsert({ key, value: JSON.stringify(value), updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) {
    console.error("[settings] write failed:", key, error.message);
    return false;
  }
  cache.delete(key);
  return true;
}

export async function writeAudit(actorEmail: string, actorRole: string, action: string, target: string, details: any = {}): Promise<void> {
  const admin = supabaseAdmin();
  if (!admin) return;
  await admin
    .from("admin_audit_logs")
    .insert({ actor_email: actorEmail || "", actor_role: actorRole || "", action, target: target || "", details })
    .then(undefined, () => {});
}

/* ----------------------------------------------------------------- merges */

const mergeSection = (def: any, val: any) => (val && typeof val === "object" ? { ...def, ...val } : def);

export async function getVtuServices(): Promise<typeof DEFAULT_SERVICES> {
  const raw = await getRawSetting("vtu_services");
  if (!raw || typeof raw !== "object") return DEFAULT_SERVICES;
  return {
    enabled: raw.enabled !== false,
    providers: { mz: raw.providers?.mz !== false, smeplug: raw.providers?.smeplug !== false, vtpass: raw.providers?.vtpass !== false },
    airtime: { enabled: raw.airtime?.enabled !== false, networks: { ...DEFAULT_SERVICES.airtime.networks, ...(raw.airtime?.networks || {}) } },
    data: { enabled: raw.data?.enabled !== false, networks: { ...DEFAULT_SERVICES.data.networks, ...(raw.data?.networks || {}) } },
    cable: { enabled: raw.cable?.enabled !== false, providers: { ...DEFAULT_SERVICES.cable.providers, ...(raw.cable?.providers || {}) } },
    electricity: { enabled: raw.electricity?.enabled !== false, discos: { ...DEFAULT_SERVICES.electricity.discos, ...(raw.electricity?.discos || {}) } },
    exam: { enabled: raw.exam?.enabled !== false, products: { ...DEFAULT_SERVICES.exam.products, ...(raw.exam?.products || {}) } },
    id_slip: { enabled: raw.id_slip?.enabled !== false },
  };
}

export async function getGateways(): Promise<typeof DEFAULT_GATEWAYS> {
  const raw = await getRawSetting("gateways");
  return {
    paystack: mergeSection(DEFAULT_GATEWAYS.paystack, raw?.paystack),
    palmpay: mergeSection(DEFAULT_GATEWAYS.palmpay, raw?.palmpay),
  } as typeof DEFAULT_GATEWAYS;
}

export async function getPlatform(): Promise<typeof DEFAULT_PLATFORM> {
  const raw = await getRawSetting("platform");
  if (!raw || typeof raw !== "object") return DEFAULT_PLATFORM;
  return {
    ...DEFAULT_PLATFORM,
    ...raw,
    notifications: { ...DEFAULT_PLATFORM.notifications, ...(raw.notifications || {}) },
  };
}

export async function getSecuritySettings(): Promise<typeof DEFAULT_SECURITY> {
  const raw = await getRawSetting("security");
  const list = Array.isArray(raw?.ipAllowlist) ? raw.ipAllowlist.filter((x: any) => typeof x === "string" && x.trim()) : [];
  // Back-compat: rows written before the DB-backed whitelist have no toggle;
  // a non-empty legacy list meant "enforce", so keep enforcing.
  const enabled = raw?.ipProtectionEnabled !== undefined ? raw.ipProtectionEnabled === true : list.length > 0;
  return { ipAllowlist: list.slice(0, 50), ipProtectionEnabled: enabled };
}

export async function getPricing(): Promise<PricingSettings> {
  const raw = await getRawSetting("pricing");
  if (!raw || typeof raw !== "object") return { markupPercent: null, slipPrices: {} };
  const m = Number(raw.markupPercent);
  const markupPercent =
    raw.markupPercent != null && Number.isFinite(m) && m >= 0 && m <= 200 ? m : null;
  const slipPrices: Record<string, number> = {};
  if (raw.slipPrices && typeof raw.slipPrices === "object") {
    for (const [k, v] of Object.entries(raw.slipPrices)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0 && n <= 1_000_000) slipPrices[k] = n;
    }
  }
  return { markupPercent, slipPrices };
}

export async function getWebsiteDraft(): Promise<WebsiteContent> {
  const raw = await getRawSetting("website_draft");
  return mergeWebsite(raw);
}

export async function getWebsitePublished(): Promise<WebsiteContent> {
  const raw = await getRawSetting("website_published");
  return mergeWebsite(raw);
}

function mergeWebsite(raw: any): WebsiteContent {
  if (!raw || typeof raw !== "object") return DEFAULT_WEBSITE;
  return {
    ...DEFAULT_WEBSITE,
    ...raw,
    announcement: { ...DEFAULT_WEBSITE.announcement, ...(raw.announcement || {}) },
    promo: { ...DEFAULT_WEBSITE.promo, ...(raw.promo || {}) },
    homeSections: { ...DEFAULT_WEBSITE.homeSections, ...(raw.homeSections || {}) },
    contact: { ...DEFAULT_WEBSITE.contact, ...(raw.contact || {}) },
    socials: { ...DEFAULT_WEBSITE.socials, ...(raw.socials || {}) },
    seo: { ...DEFAULT_WEBSITE.seo, ...(raw.seo || {}) },
    legal: { ...DEFAULT_WEBSITE.legal, ...(raw.legal || {}) },
    navLinks: Array.isArray(raw.navLinks) ? raw.navLinks : DEFAULT_WEBSITE.navLinks,
  };
}

export async function getPublishedFaqs(): Promise<{ q: string; a: string }[] | null> {
  const raw = await getRawSetting("website_faqs");
  if (!Array.isArray(raw) || raw.length === 0) return null;
  return raw.filter((f) => f && typeof f.q === "string" && typeof f.a === "string").slice(0, 100);
}

export async function getHomeBanners(): Promise<HomeBanner[]> {
  const raw = await getRawSetting("home_banners");
  if (!Array.isArray(raw)) return DEFAULT_HOME_BANNERS;
  const clean = raw
    .filter((b: any) => b && typeof b.imageUrl === "string" && b.imageUrl.trim())
    .map((b: any) => ({
      imageUrl: String(b.imageUrl).trim().slice(0, 600),
      title: typeof b.title === "string" ? b.title.trim().slice(0, 80) : "",
      link: (["", "airtime", "data", "cable", "electricity", "exam", "wallet"] as const).includes(b.link) ? b.link : "",
    }))
    .slice(0, 12);
  return clean.length ? clean : DEFAULT_HOME_BANNERS;
}

/* ----------------------------------------------------------------- checks */

const DISCO_BY_SERVICE: Record<string, string> = {
  "ibadan-electric": "ibedc",
  "ikeja-electric": "ikedc",
  "eko-electric": "ekedc",
  "abuja-electric": "aedc",
  "benin-electric": "bedc",
  "portharcourt-electric": "phed",
  "kaduna-electric": "kaedco",
  "kano-electric": "kedco",
  "enugu-electric": "eedc",
  "jos-electric": "jedc",
  "aba-electric": "aba",
};

export function networkKeyFor(serviceID: string): string {
  const s = serviceID.toLowerCase().replace(/-data$/, "");
  if (s.startsWith("mtn")) return "mtn";
  if (s.startsWith("airtel")) return "airtel";
  if (s.startsWith("glo")) return "glo";
  if (s.startsWith("9mobile") || s.startsWith("etisalat")) return "9mobile";
  return s;
}

/** Is this purchase allowed under current service toggles? Returns a reason when blocked. */
export function serviceBlockReason(
  services: Awaited<ReturnType<typeof getVtuServices>>,
  category: string,
  serviceID: string
): string | null {
  if (!services.enabled) return "VTU services are temporarily unavailable.";
  if (category === "airtime") {
    if (!services.airtime.enabled) return "Airtime is temporarily unavailable.";
    if (services.airtime.networks[networkKeyFor(serviceID)] === false) return "This network is temporarily unavailable for airtime.";
  } else if (category === "data") {
    if (!services.data.enabled) return "Data is temporarily unavailable.";
    if (services.data.networks[networkKeyFor(serviceID)] === false) return "This network is temporarily unavailable for data.";
  } else if (category === "cable") {
    if (!services.cable.enabled) return "Cable TV is temporarily unavailable.";
    const prov = serviceID.toLowerCase();
    if (services.cable.providers[prov] === false) return "This cable provider is temporarily unavailable.";
  } else if (category === "electricity") {
    if (!services.electricity.enabled) return "Electricity is temporarily unavailable.";
    const disco = DISCO_BY_SERVICE[serviceID.toLowerCase()];
    if (disco && services.electricity.discos[disco] === false) return "This DISCO is temporarily unavailable.";
  } else if (category === "exam") {
    if (!services.exam.enabled) return "Exam PINs are temporarily unavailable.";
    const prod = serviceID.toLowerCase();
    if (services.exam.products[prod] === false) return "This exam product is temporarily unavailable.";
  }
  return null;
}
