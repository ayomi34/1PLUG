// GET  /api/admin/settings — merged settings for the panel (defaults + DB)
// POST /api/admin/settings {key, value} — sanitized, role-gated, audited write.
// Keys: vtu_services | gateways | platform | security | admin_accounts |
//       website_draft | website_published | website_faqs
import { NextResponse } from "next/server";
import { requireAdmin, requireRole, effectiveAdmins, clientIp, type AdminRole } from "@/lib/admin";
import { parseAllowEntry, ipMatchesEntry, normalizeIp } from "@/lib/ip-utils";
import { getIpWhitelist, findMatchingEntry } from "@/lib/admin-ip";
import {
  SETTING_KEYS,
  type SettingKey,
  DEFAULT_SERVICES,
  DEFAULT_GATEWAYS,
  DEFAULT_PLATFORM,
  DEFAULT_WEBSITE,
  getVtuServices,
  getGateways,
  getPlatform,
  getSecuritySettings,
  getWebsiteDraft,
  getWebsitePublished,
  getPublishedFaqs,
  getHomeBanners,
  setRawSetting,
  writeAudit,
} from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WRITE_ROLES: Record<SettingKey, AdminRole[]> = {
  vtu_services: ["super_admin", "admin"],
  gateways: ["super_admin", "admin", "finance"],
  platform: ["super_admin", "admin", "finance"],
  security: ["super_admin"],
  admin_accounts: ["super_admin"],
  website_draft: ["super_admin", "admin"],
  website_published: ["super_admin", "admin"],
  website_faqs: ["super_admin", "admin"],
  pricing: ["super_admin", "admin", "finance"],
  home_banners: ["super_admin", "admin"],
};

/* ------------------------------------------------------------ sanitizers */

const bool = (v: any, def: boolean) => (typeof v === "boolean" ? v : def);
const num = (v: any, def: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
};
const str = (v: any, max: number, def = "") =>
  typeof v === "string" ? v.trim().slice(0, max) : def;
const urlOk = (v: any, max = 500): string => {
  const s = str(v, max);
  if (!s) return "";
  return /^(https?:\/\/|\/|mailto:)/i.test(s) ? s : "";
};
const colorOk = (v: any): string => {
  const s = str(v, 16);
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : "";
};
const boolMap = (def: Record<string, boolean>, val: any): Record<string, boolean> => {
  const out: Record<string, boolean> = {};
  for (const k of Object.keys(def)) out[k] = bool(val?.[k], def[k]);
  return out;
};

function sanitizeServices(v: any) {
  const d = DEFAULT_SERVICES;
  return {
    enabled: bool(v?.enabled, d.enabled),
    providers: { mz: bool(v?.providers?.mz, true), smeplug: bool(v?.providers?.smeplug, true), vtpass: bool(v?.providers?.vtpass, true) },
    airtime: { enabled: bool(v?.airtime?.enabled, true), networks: boolMap(d.airtime.networks, v?.airtime?.networks) },
    data: { enabled: bool(v?.data?.enabled, true), networks: boolMap(d.data.networks, v?.data?.networks) },
    cable: { enabled: bool(v?.cable?.enabled, true), providers: boolMap(d.cable.providers, v?.cable?.providers) },
    electricity: { enabled: bool(v?.electricity?.enabled, true), discos: boolMap(d.electricity.discos, v?.electricity?.discos) },
    exam: { enabled: bool(v?.exam?.enabled, true), products: boolMap(d.exam.products, v?.exam?.products) },
    id_slip: { enabled: bool(v?.id_slip?.enabled, true) },
  };
}

function sanitizeGateways(v: any) {
  const paystack = { enabled: bool(v?.paystack?.enabled, true), primary: bool(v?.paystack?.primary, true) };
  const palmpay = { enabled: bool(v?.palmpay?.enabled, true), primary: bool(v?.palmpay?.primary, false) };
  if (paystack.primary && palmpay.primary) palmpay.primary = false;
  if (!paystack.primary && !palmpay.primary) {
    if (paystack.enabled) paystack.primary = true;
    else if (palmpay.enabled) palmpay.primary = true;
  }
  return { paystack, palmpay };
}

const CURRENCIES = ["NGN", "USD", "GBP", "EUR"];
const TIMEZONES = ["Africa/Lagos", "UTC", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Asia/Dubai", "Asia/Kolkata"];

function sanitizePlatform(v: any) {
  const d = DEFAULT_PLATFORM;
  const notif = d.notifications;
  return {
    maintenanceMode: bool(v?.maintenanceMode, d.maintenanceMode),
    maintenanceMessage: str(v?.maintenanceMessage, 200, d.maintenanceMessage) || d.maintenanceMessage,
    currency: CURRENCIES.includes(v?.currency) ? v.currency : d.currency,
    timezone: TIMEZONES.includes(v?.timezone) ? v.timezone : d.timezone,
    siteName: str(v?.siteName, 40, d.siteName) || d.siteName,
    minFundingNgn: num(v?.minFundingNgn, d.minFundingNgn, 0, 1_000_000),
    maxFundingNgn: num(v?.maxFundingNgn, d.maxFundingNgn, 0, 100_000_000),
    minPurchaseNgn: num(v?.minPurchaseNgn, d.minPurchaseNgn, 0, 1_000_000),
    maxPurchaseNgn: num(v?.maxPurchaseNgn, d.maxPurchaseNgn, 0, 100_000_000),
    autoRecheck: bool(v?.autoRecheck, d.autoRecheck),
    notifications: {
      mzLow: bool(v?.notifications?.mzLow, notif.mzLow),
      stuck: bool(v?.notifications?.stuck, notif.stuck),
      kyc: bool(v?.notifications?.kyc, notif.kyc),
      tickets: bool(v?.notifications?.tickets, notif.tickets),
      topups: bool(v?.notifications?.topups, notif.topups),
    },
  };
}

function sanitizeSecurity(v: any, currentEnabled: boolean) {
  const list = Array.isArray(v?.ipAllowlist) ? v.ipAllowlist : [];
  const clean = list
    .map((x: any) => (typeof x === "string" ? parseAllowEntry(x)?.canonical || "" : ""))
    .filter(Boolean)
    .slice(0, 50);
  return {
    ipAllowlist: [...new Set(clean)],
    ipProtectionEnabled: typeof v?.ipProtectionEnabled === "boolean" ? v.ipProtectionEnabled : currentEnabled,
  };
}

const ROLES: AdminRole[] = ["super_admin", "admin", "finance", "support"];
function sanitizeAccounts(v: any) {
  const list = Array.isArray(v) ? v : [];
  const byEmail = new Map<string, any>();
  for (const r of list.slice(0, 100)) {
    if (!r || typeof r.email !== "string") continue;
    const email = r.email.trim().toLowerCase();
    if (!/.+@.+\..+/.test(email)) continue;
    byEmail.set(email, {
      email,
      role: ROLES.includes(r.role) ? r.role : "admin",
      disabled: r.disabled === true,
    });
  }
  return [...byEmail.values()];
}

function sanitizeWebsite(v: any) {
  const d = DEFAULT_WEBSITE;
  const navLinks = (Array.isArray(v?.navLinks) ? v.navLinks : [])
    .slice(0, 10)
    .map((l: any) => ({ label: str(l?.label, 40), href: urlOk(l?.href, 200), visible: bool(l?.visible, true) }))
    .filter((l: any) => l.label && l.href);
  return {
    heroTitle: str(v?.heroTitle, 120, d.heroTitle) || d.heroTitle,
    heroSubtitle: str(v?.heroSubtitle, 300, d.heroSubtitle),
    heroButton: str(v?.heroButton, 40, d.heroButton) || d.heroButton,
    announcement: { enabled: bool(v?.announcement?.enabled, false), text: str(v?.announcement?.text, 200) },
    promo: { enabled: bool(v?.promo?.enabled, false), imageUrl: urlOk(v?.promo?.imageUrl), linkUrl: urlOk(v?.promo?.linkUrl) },
    logoUrl: urlOk(v?.logoUrl),
    brandColor: colorOk(v?.brandColor),
    homeSections: boolMap(d.homeSections, v?.homeSections),
    navLinks,
    contact: {
      whatsapp: str(v?.contact?.whatsapp, 30),
      email: str(v?.contact?.email, 120),
      communityUrl: urlOk(v?.contact?.communityUrl),
    },
    socials: {
      twitter: urlOk(v?.socials?.twitter, 300),
      instagram: urlOk(v?.socials?.instagram, 300),
      facebook: urlOk(v?.socials?.facebook, 300),
      telegram: urlOk(v?.socials?.telegram, 300),
      linkedin: urlOk(v?.socials?.linkedin, 300),
    },
    seo: { title: str(v?.seo?.title, 120), description: str(v?.seo?.description, 320) },
    legal: { termsText: str(v?.legal?.termsText, 20000), privacyText: str(v?.legal?.privacyText, 20000) },
  };
}

function sanitizeFaqs(v: any) {
  if (!Array.isArray(v)) return [];
  return v
    .slice(0, 100)
    .map((f) => ({ q: str(f?.q, 300), a: str(f?.a, 2000) }))
    .filter((f) => f.q && f.a);
}

const BANNER_LINKS = ["", "airtime", "data", "cable", "electricity", "exam", "wallet"];
function sanitizeBanners(v: any) {
  const list = Array.isArray(v) ? v : [];
  return list
    .slice(0, 12)
    .map((b: any) => {
      const imageUrl = typeof b?.imageUrl === "string" ? b.imageUrl.trim().slice(0, 600) : "";
      if (!imageUrl || !(imageUrl.startsWith("/") || /^https:\/\//i.test(imageUrl))) return null;
      return {
        imageUrl,
        title: str(b?.title, 80),
        link: BANNER_LINKS.includes(b?.link) ? b.link : "",
      };
    })
    .filter(Boolean);
}

/* ------------------------------------------------------------------ routes */

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const [vtu, gateways, platform, security, accounts, draft, published, faqs, homeBanners] = await Promise.all([
    getVtuServices(),
    getGateways(),
    getPlatform(),
    getSecuritySettings(),
    effectiveAdmins(),
    getWebsiteDraft(),
    getWebsitePublished(),
    getPublishedFaqs(),
    getHomeBanners(),
  ]);
  return NextResponse.json({
    me: { email: auth.email, role: auth.role },
    vtu_services: vtu,
    gateways,
    platform,
    security,
    admin_accounts: accounts,
    website_draft: draft,
    website_published: published,
    website_faqs: faqs ?? [],
    home_banners: homeBanners,
  });
}

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const key = String(body.key || "") as SettingKey;
  if (!SETTING_KEYS.includes(key)) return NextResponse.json({ error: "Unknown settings key" }, { status: 400 });

  const auth = await requireRole(req, WRITE_ROLES[key]);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });

  let value: any;
  switch (key) {
    case "vtu_services":
      value = sanitizeServices(body.value);
      // Safety: never allow both providers off while services are enabled.
      if (value.enabled && !value.providers.mz && !value.providers.smeplug) {
        return NextResponse.json({ error: "At least one provider (MZ or SMEPlug) must stay enabled" }, { status: 400 });
      }
      break;
    case "gateways":
      value = sanitizeGateways(body.value);
      break;
    case "platform":
      value = sanitizePlatform(body.value);
      break;
    case "security": {
      const current = await getSecuritySettings();
      value = sanitizeSecurity(body.value, current.ipProtectionEnabled);
      // Self-lockout guard: protection may only be ON if the caller's own
      // current IP matches the submitted legacy list OR an active DB entry.
      if (value.ipProtectionEnabled) {
        const myIp = normalizeIp(clientIp(req));
        const inSubmitted = myIp ? value.ipAllowlist.some((e: string) => ipMatchesEntry(myIp, e)) : false;
        const inDb = findMatchingEntry(await getIpWhitelist(), myIp);
        if (!inSubmitted && !inDb) {
          return NextResponse.json(
            { error: `Your current IP (${clientIp(req)}) is not approved — approve it first or you'll lock yourself out` },
            { status: 400 }
          );
        }
      }
      break;
    }
    case "admin_accounts": {
      value = sanitizeAccounts(body.value);
      const eff = await effectiveAdmins();
      const merged = new Map(eff.map((a) => [a.email, { ...a }]));
      for (const r of value) merged.set(r.email, { ...merged.get(r.email), ...r, source: "roster" as const });
      const hasSuper = [...merged.values()].some((a) => a.role === "super_admin" && !a.disabled);
      if (!hasSuper) {
        return NextResponse.json({ error: "At least one enabled Super Admin must remain" }, { status: 400 });
      }
      break;
    }
    case "website_draft":
    case "website_published":
      value = sanitizeWebsite(body.value);
      break;
    case "website_faqs":
      value = sanitizeFaqs(body.value);
      break;
    case "home_banners":
      value = sanitizeBanners(body.value);
      break;
  }

  const saved = await setRawSetting(key, value);
  if (!saved) return NextResponse.json({ error: "Could not save settings (database unavailable)" }, { status: 503 });

  await writeAudit(auth.email, auth.role, `settings.${key}`, key, {});
  return NextResponse.json({ ok: true, key, value });
}
