// Catalogue of services/plan codes.
//
// Airtime + data serviceIDs and the first data plans are the exact VTPass
// codes used by the GitHub source project (dreww01/VTU, transactions/services).
// Cable / exam / extra DISCO codes follow the public VTPass serviceID naming.
// IMPORTANT: prices here are the fallback catalogue used only if a live
// variation lookup fails. Normally the app fetches real variations from
// VTPass GET /service-variations and charges those (+ markup).

export type Category = "airtime" | "data" | "cable" | "electricity" | "exam";
export type TxStatus = "pending" | "completed" | "failed";

export interface Plan {
  code: string; // VTPass variation_code
  name: string;
  amount: number; // NGN (cost in live mode before markup; sell price if markup = 0)
}

export interface Network {
  id: string;
  label: string;
  color: string; // brand circle bg
  textOn: string;
  logo: string; // /public/logos/*.png
  airtimeServiceId: string;
  dataServiceId: string;
  prefixes: string[];
}

export const NETWORKS: Network[] = [
  {
    id: "mtn",
    label: "MTN",
    logo: "/logos/mtn.png",
    color: "#ffcc00",
    textOn: "#111111",
    airtimeServiceId: "mtn",
    dataServiceId: "mtn-data",
    prefixes: ["0803", "0806", "0703", "0706", "0813", "0816", "0810", "0814", "0903", "0906", "0913", "0916", "0704", "0915"],
  },
  {
    id: "airtel",
    label: "Airtel",
    logo: "/logos/airtel.png",
    color: "#e40000",
    textOn: "#ffffff",
    airtimeServiceId: "airtel",
    dataServiceId: "airtel-data",
    prefixes: ["0802", "0808", "0701", "0708", "0812", "0901", "0902", "0904", "0907", "0912"],
  },
  {
    id: "glo",
    label: "Glo",
    logo: "/logos/glo.png",
    color: "#00a651",
    textOn: "#ffffff",
    airtimeServiceId: "glo",
    dataServiceId: "glo-data",
    prefixes: ["0805", "0807", "0705", "0811", "0815", "0905", "0915"],
  },
  {
    id: "9mobile",
    label: "9mobile",
    logo: "/logos/9mobile.png",
    color: "#006b3f",
    textOn: "#ffffff",
    airtimeServiceId: "etisalat", // VTPass still uses 'etisalat'
    dataServiceId: "etisalat-data",
    prefixes: ["0809", "0817", "0818", "0908", "0909"],
  },
];

export function networkById(id: string): Network {
  return NETWORKS.find((n) => n.id === id) ?? NETWORKS[0];
}

/** Detect Nigerian network from the first 4 digits of a phone number. */
export function detectNetwork(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  const local = digits.startsWith("234") ? "0" + digits.slice(3) : digits;
  const prefix = local.slice(0, 4);
  for (const n of NETWORKS) if (n.prefixes.includes(prefix)) return n.id;
  return null;
}

// Fallback data catalogue — first three plans per network are the exact
// variation codes from the source project; the rest follow the same pattern.
export const DATA_PLANS: Record<string, Plan[]> = {
  mtn: [
    { code: "mtn-10mb-100", name: "MTN 100MB – 24 hrs", amount: 100 },
    { code: "mtn-50mb-200", name: "MTN 200MB – 2 days", amount: 200 },
    { code: "mtn-100mb-1000", name: "MTN 1.5GB – 30 days", amount: 1000 },
    { code: "mtn-500mb-500", name: "MTN 500MB – 30 days", amount: 500 },
    { code: "mtn-1gb-300", name: "MTN 1GB – 30 days", amount: 300 },
    { code: "mtn-2gb-800", name: "MTN 2GB – 30 days", amount: 800 },
    { code: "mtn-3gb-1200", name: "MTN 3GB – 30 days", amount: 1200 },
    { code: "mtn-5gb-2000", name: "MTN 5GB – 30 days", amount: 2000 },
    { code: "mtn-10gb-3500", name: "MTN 10GB – 30 days", amount: 3500 },
    { code: "mtn-25gb-sme-10000", name: "MTN 25GB SME – 1 Month", amount: 10000 },
    { code: "mtn-165gb-sme-50000", name: "MTN 165GB SME – 2 Months", amount: 50000 },
    { code: "mtn-360gb-sme-100000", name: "MTN 360GB SME – 3 Months", amount: 100000 },
  ],
  airtel: [
    { code: "airt-100", name: "Airtel 75MB – 1 day", amount: 100 },
    { code: "airt-200", name: "Airtel 200MB – 3 days", amount: 200 },
    { code: "airt-500", name: "Airtel 750MB – 14 days", amount: 500 },
    { code: "airt-1000", name: "Airtel 1.5GB – 30 days", amount: 1000 },
    { code: "airt-1500", name: "Airtel 2GB – 30 days", amount: 1500 },
    { code: "airt-2000", name: "Airtel 3GB – 30 days", amount: 2000 },
    { code: "airt-3000", name: "Airtel 6GB – 30 days", amount: 3000 },
  ],
  glo: [
    { code: "glo100", name: "Glo 105MB – 2 days", amount: 100 },
    { code: "glo200", name: "Glo 350MB – 4 days", amount: 200 },
    { code: "glo500", name: "Glo 1.05GB – 14 days", amount: 500 },
    { code: "glo1000", name: "Glo 2.9GB – 30 days", amount: 1000 },
    { code: "glo2000", name: "Glo 5.8GB – 30 days", amount: 2000 },
    { code: "glo3000", name: "Glo 7.7GB – 30 days", amount: 3000 },
    { code: "glo5000", name: "Glo 13.25GB – 30 days", amount: 5000 },
    { code: "glo-dg-70", name: "Glo 200MB SME – 14 days", amount: 70 },
    { code: "glo-dg-160-14", name: "Glo 500MB SME – 14 days", amount: 160 },
    { code: "glo-dg-320", name: "Glo 1GB SME – 30 days", amount: 320 },
    { code: "glo-dg-640", name: "Glo 2GB SME – 30 days", amount: 640 },
    { code: "glo-dg-960", name: "Glo 3GB SME – 30 days", amount: 960 },
    { code: "glo-dg-1600", name: "Glo 5GB SME – 30 days", amount: 1600 },
    { code: "glo-dg-3100", name: "Glo 10GB SME – 30 days", amount: 3100 },
  ],
  "9mobile": [
    { code: "eti-100", name: "9mobile 100MB – 1 day", amount: 100 },
    { code: "eti-200", name: "9mobile 650MB – 1 day", amount: 200 },
    { code: "eti-500", name: "9mobile 500MB – 30 days", amount: 500 },
    { code: "eti-1000", name: "9mobile 1.5GB – 30 days", amount: 1000 },
    { code: "eti-2000", name: "9mobile 3GB – 30 days", amount: 2000 },
    { code: "eti-3000", name: "9mobile 5.5GB – 30 days", amount: 3000 },
  ],
};

export interface CableProvider {
  id: string;
  label: string;
  serviceId: string;
  logo: string; // /public/logos/*.png
  plans: Plan[];
}

export const CABLE_PROVIDERS: CableProvider[] = [
  {
    id: "dstv",
    label: "DStv",
    logo: "/logos/dstv.png",
    serviceId: "dstv",
    plans: [
      { code: "dstv-padi", name: "DStv Padi", amount: 2950 },
      { code: "dstv-yanga", name: "DStv Yanga", amount: 3800 },
      { code: "dstv-confam", name: "DStv Confam", amount: 6500 },
      { code: "dstv-compact", name: "DStv Compact", amount: 10500 },
      { code: "dstv-compact-plus", name: "DStv Compact Plus", amount: 16800 },
      { code: "dstv-premium", name: "DStv Premium", amount: 26200 },
    ],
  },
  {
    id: "gotv",
    label: "GOtv",
    logo: "/logos/gotv.png",
    serviceId: "gotv",
    plans: [
      { code: "gotv-smallie", name: "GOtv Smallie", amount: 1100 },
      { code: "gotv-jolli", name: "GOtv Jolli", amount: 2750 },
      { code: "gotv-jinja", name: "GOtv Jinja", amount: 3900 },
      { code: "gotv-max", name: "GOtv Max", amount: 4850 },
      { code: "gotv-supermax", name: "GOtv Supa Max", amount: 6450 },
    ],
  },
  {
    id: "startimes",
    label: "Startimes",
    logo: "/logos/startimes.png",
    serviceId: "startimes",
    plans: [
      { code: "startimes-nova", name: "Startimes Nova", amount: 1200 },
      { code: "startimes-basic", name: "Startimes Basic", amount: 2350 },
      { code: "startimes-smart", name: "Startimes Smart", amount: 3300 },
      { code: "startimes-classic", name: "Startimes Classic", amount: 4700 },
      { code: "startimes-super", name: "Startimes Super", amount: 6500 },
    ],
  },
];

export interface Disco {
  id: string;
  label: string;
  serviceId: string;
  note?: string;
}

// First nine are the exact DISCO_SERVICE_ID_MAP from the source project,
// plus IBEDC (Ibadan) and JED/YED — verify the serviceID in your VTPass
// dashboard before going live (variations lookup will confirm availability).
export const DISCOS: Disco[] = [
  { id: "ibedc", label: "IBEDC — Ibadan", serviceId: "ibadan-electric", note: " serving Oyo & Ibadan" },
  { id: "ikedc", label: "IKEDC — Ikeja", serviceId: "ikeja-electric" },
  { id: "ekedc", label: "EKEDC — Eko", serviceId: "eko-electric" },
  { id: "aedc", label: "AEDC — Abuja", serviceId: "abuja-electric" },
  { id: "bedc", label: "BEDC — Benin", serviceId: "benin-electric" },
  { id: "phed", label: "PHED — Port Harcourt", serviceId: "portharcourt-electric" },
  { id: "kaedco", label: "KAEDCO — Kaduna", serviceId: "kaduna-electric" },
  { id: "kedco", label: "KEDCO — Kano", serviceId: "kano-electric" },
  { id: "eedc", label: "EEDC — Enugu", serviceId: "enugu-electric" },
  { id: "jedc", label: "JED — Jos", serviceId: "jos-electric" },
  { id: "aba", label: "ABA — Aba (APL)", serviceId: "aba-electric" },
];

export interface ExamProduct {
  id: string;
  label: string;
  serviceId: string;
  variationCode: string;
  amount: number;
  hint: string;
}

export const EXAMS: ExamProduct[] = [
  { id: "waec", label: "WAEC", serviceId: "waec", variationCode: "waecdirect", amount: 5000, hint: "WASSCE/GCE result checker PIN, delivered instantly" },
  { id: "neco", label: "NECO", serviceId: "neco", variationCode: "neco", amount: 2600, hint: "Result checker PIN / token" },
  { id: "jamb", label: "JAMB", serviceId: "jamb", variationCode: "utme-no-mock", amount: 7200, hint: "Enter your JAMB profile ID as the reference number" },
  { id: "nabteb", label: "NABTEB", serviceId: "nabteb", variationCode: "nabteb", amount: 1700, hint: "Result checker PIN" },
];

/**
 * Customer sell prices for regulated education products. VTPass's sandbox
 * variation_amounts are stale for these (WAEC ₦900; JAMB ₦6,200/₦7,700
 * excludes the ₦1,000 reading text), while the approved customer totals are
 * WAEC ePIN ₦5,000 and JAMB UTME ₦7,200 (no mock) / ₦8,700 (with mock).
 * The server charges max(override, live provider amount + markup), so if
 * VTPass live prices rise above these, the charged price follows VTPass.
 */
export const EXAM_SELL_PRICE_OVERRIDES: Record<string, number> = {
  waecdirect: 5000,
  "utme-no-mock": 7200,
  "utme-mock": 8700,
};

/** Fallback plans for a VTPass serviceID (used only on live lookup failure). */
export function fallbackPlansForService(serviceId: string): Plan[] {
  for (const n of NETWORKS) if (n.dataServiceId === serviceId) return DATA_PLANS[n.id] ?? [];
  for (const c of CABLE_PROVIDERS) if (c.serviceId === serviceId) return c.plans;
  const exam = EXAMS.find((e) => e.serviceId === serviceId);
  if (exam) return [{ code: exam.variationCode, name: `${exam.label} PIN`, amount: exam.amount }];
  return [];
}

export const CATEGORIES: { id: Category; label: string; blurb: string }[] = [
  { id: "airtime", label: "Airtime", blurb: "MTN · Airtel · Glo · 9mobile" },
  { id: "data", label: "Data", blurb: "SME & direct bundles, all networks" },
  { id: "cable", label: "Cable TV", blurb: "DStv · GOtv · Startimes" },
  { id: "electricity", label: "Electricity", blurb: "Prepaid token & postpaid bills" },
  { id: "exam", label: "Exam PINs", blurb: "WAEC · NECO · JAMB · NABTEB" },
];

export interface NigerianBank {
  code: string; // CBN/NIP bank code
  name: string;
}

/** Major Nigerian banks for saved payout accounts (name + CBN code). */
export const NIGERIAN_BANKS: NigerianBank[] = [
  { code: "044", name: "Access Bank" },
  { code: "063", name: "Access Bank (Diamond)" },
  { code: "058", name: "Guaranty Trust Bank (GTB)" },
  { code: "057", name: "Zenith Bank" },
  { code: "033", name: "United Bank for Africa (UBA)" },
  { code: "011", name: "First Bank" },
  { code: "221", name: "Stanbic IBTC" },
  { code: "070", name: "Fidelity Bank" },
  { code: "214", name: "First City Monument Bank (FCMB)" },
  { code: "076", name: "Polaris Bank" },
  { code: "035", name: "Wema Bank" },
  { code: "232", name: "Sterling Bank" },
  { code: "082", name: "Keystone Bank" },
  { code: "030", name: "Heritage Bank" },
  { code: "032", name: "Union Bank" },
  { code: "056", name: "Ecobank" },
  { code: "068", name: "Standard Chartered" },
  { code: "023", name: "Citibank" },
  { code: "215", name: "Unity Bank" },
  { code: "101", name: "Providus Bank" },
  { code: "100", name: "SunTrust Bank" },
  { code: "301", name: "Jaiz Bank" },
  { code: "302", name: "TajBank" },
  { code: "102", name: "Titan Trust Bank" },
];
