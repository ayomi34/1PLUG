// NIN slip (ID verification) product definitions — shared by the dashboard
// form (display prices) and the server purchase route (wallet debit).
//
// Slip types mirror MZ Telecoms' own Verify NIN page:
//   Information / Regular Slip / Standard Slip / Premium Slip
// MZ's web app charges agents per slip type (Regular is ₦200 there — seen
// live in MZ's Amount field). SELL prices below are OnePlug's retail prices,
// deliberately set above MZ's agent charges; the owner can override any of
// them server-side via MZ_NIN_SLIP_SELL_<TYPE>_NGN env vars (takes effect
// on the next deployment) after confirming MZ's exact amounts per type.
export type NinSlipType = "information" | "regular" | "standard" | "premium";
export type NinVerifyMethod = "nin" | "pnv";

export interface NinSlipOption {
  value: NinSlipType;
  label: string;
  /** Value MZ's own Verify NIN form sends for this slip ("logo" = Information). */
  mzValue: string;
  /** OnePlug sell price in NGN (wallet debit). */
  price: number;
  blurb: string;
}

export const NIN_SLIP_OPTIONS: NinSlipOption[] = [
  { value: "information", label: "Information", mzValue: "logo", price: 200, blurb: "Basic NIN details only" },
  { value: "regular", label: "Regular Slip", mzValue: "regular", price: 250, blurb: "Printable NIN slip with photo & details" },
  { value: "standard", label: "Standard Slip", mzValue: "standard", price: 600, blurb: "Enhanced slip with QR code" },
  { value: "premium", label: "Premium Slip", mzValue: "premium", price: 1000, blurb: "Full-colour official slip (front & back)" },
];

export function ninSlipOption(value: string): NinSlipOption | undefined {
  return NIN_SLIP_OPTIONS.find((o) => o.value === value);
}

/** Server-side sell price: env override per type wins over the default. */
export function ninSlipSellPrice(value: NinSlipType): number {
  const opt = ninSlipOption(value);
  const fallback = opt?.price ?? 250;
  const override = Number(process.env[`MZ_NIN_SLIP_SELL_${value.toUpperCase()}_NGN`] || "");
  return Number.isFinite(override) && override > 0 ? override : fallback;
}
