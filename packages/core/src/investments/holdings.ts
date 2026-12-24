import type { Cents, Holding } from "../domain.ts";

export interface HoldingRow {
  symbol: string | null;
  quantity: string | null;
  valueCents: Cents;
  sharePercent: number;
  costBasisCents: Cents | null;
  gainCents: Cents | null;
  gainRatio: number | null;
}

const QUANTITY_STEPS = 10_000;
const RATIO_STEPS = 1_000;

export const formatQuantity = (quantity: number): string =>
  String(Math.round(quantity * QUANTITY_STEPS + 1e-6) / QUANTITY_STEPS);

const gainOf = ({ valueCents, costBasisCents }: Holding) => {
  if (costBasisCents === null || costBasisCents <= 0) return { gainCents: null, gainRatio: null };
  const gainCents = valueCents - costBasisCents;
  const size = Math.round((Math.abs(gainCents) * RATIO_STEPS) / costBasisCents) / RATIO_STEPS;
  return { gainCents, gainRatio: gainCents < 0 ? -size : size };
};

export const holdingRows = (holdings: Holding[], balanceCents: Cents): HoldingRow[] => {
  if (holdings.length === 0) return [];
  const held = holdings.reduce((sum, h) => sum + h.valueCents, 0);
  const whole = Math.max(balanceCents, held);
  const share = (cents: Cents) => (whole === 0 ? 0 : Math.round((100 * cents) / whole));
  const rows: HoldingRow[] = [...holdings]
    .sort((a, b) => b.valueCents - a.valueCents || a.symbol.localeCompare(b.symbol))
    .map((h) => ({
      symbol: h.symbol,
      // Too small to print is no share line, not "0 shares".
      quantity: formatQuantity(h.quantity) === "0" ? null : formatQuantity(h.quantity),
      valueCents: h.valueCents,
      sharePercent: share(h.valueCents),
      costBasisCents: h.costBasisCents,
      ...gainOf(h),
    }));
  const cash = balanceCents - held;
  if (cash <= 0) return rows;
  return [
    ...rows,
    {
      symbol: null,
      quantity: null,
      valueCents: cash,
      sharePercent: share(cash),
      costBasisCents: null,
      gainCents: null,
      gainRatio: null,
    },
  ];
};
