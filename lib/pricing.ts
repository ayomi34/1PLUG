// SERVER ONLY — effective price regulation resolution.
// Precedence: Admin panel (app_settings "pricing") > server env > code defaults.
import { getPricing } from "./settings";
import { NIN_SLIP_OPTIONS, type NinSlipType } from "./id-slip";

export function envMarkupPercent(): number {
  const n = Number(process.env.PRICE_MARKUP_PERCENT || 0);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** cost + regulated markup %, rounded to 2dp (the house rounding rule). */
export function applyMarkupTo(cost: number, pct: number): number {
  return Math.round(cost * (1 + pct / 100) * 100) / 100;
}

export async function effectiveMarkupPercent(): Promise<number> {
  const { markupPercent } = await getPricing();
  return markupPercent ?? envMarkupPercent();
}

function envSlipPrice(value: NinSlipType): number | null {
  const n = Number(process.env[`MZ_NIN_SLIP_SELL_${value.toUpperCase()}_NGN`] || "");
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function effectiveSlipPrice(value: NinSlipType): Promise<number> {
  const { slipPrices } = await getPricing();
  const db = slipPrices[value];
  if (db != null) return db;
  return envSlipPrice(value) ?? NIN_SLIP_OPTIONS.find((o) => o.value === value)?.price ?? 250;
}

export type PriceSource = "panel" | "env" | "default";

export async function pricingSummary() {
  const p = await getPricing();
  return {
    markupPercent: p.markupPercent ?? envMarkupPercent(),
    markupSource: (p.markupPercent != null
      ? "panel"
      : process.env.PRICE_MARKUP_PERCENT
        ? "env"
        : "default") as PriceSource,
    slipPrices: NIN_SLIP_OPTIONS.map((o) => {
      const db = p.slipPrices[o.value];
      const env = envSlipPrice(o.value);
      return {
        value: o.value,
        label: o.label,
        sellPriceNgn: db ?? env ?? o.price,
        defaultPriceNgn: o.price,
        source: (db != null ? "panel" : env != null ? "env" : "default") as PriceSource,
      };
    }),
  };
}
