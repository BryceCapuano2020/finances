import type { Cents, Holding } from "../domain.ts";

export interface HoldingRow {
  symbol: string | null;
  quantity: string | null;
  valueCents: Cents | null;
  sharePercent: number | null;
  costBasisCents: Cents | null;
  gainCents: Cents | null;
  gainRatio: number | null;
}

const QUANTITY_STEPS = 10_000;
const RATIO_STEPS = 1_000;

export const formatQuantity = (quantity: number): string =>
  String(Math.round(quantity * QUANTITY_STEPS + 1e-6) / QUANTITY_STEPS);

// Unknown, or too small to print, is no share line.
const quantityOf = (quantity: number | null) => {
  if (quantity === null) return null;
  const text = formatQuantity(quantity);
  return text === "0" ? null : text;
};

const gainOf = ({ quantity, valueCents, costBasisCents }: Holding) => {
  const owed = (quantity ?? 0) < 0 || (valueCents ?? 0) < 0;
  if (owed || valueCents === null || costBasisCents === null || costBasisCents <= 0)
    return { gainCents: null, gainRatio: null };
  const gainCents = valueCents - costBasisCents;
  const size = Math.round((Math.abs(gainCents) * RATIO_STEPS) / costBasisCents) / RATIO_STEPS;
  return { gainCents, gainRatio: gainCents < 0 ? -size : size };
};

export const sharesLabel = (quantity: string) =>
  `${quantity} ${Math.abs(Number(quantity)) === 1 ? "share" : "shares"}`;

export const isCash = ({ symbol }: Pick<Holding, "symbol">) => symbol.startsWith("CUR:");

export const holdingRows = (holdings: Holding[], balanceCents: Cents | null): HoldingRow[] => {
  if (holdings.length === 0) return [];
  const sumOf = (of: Holding[]) => of.reduce((sum, h) => sum + (h.valueCents ?? 0), 0);
  const securities = holdings.filter((h) => !isCash(h));
  const positions = holdings.filter(isCash);
  const borrowed = positions.some((h) => (h.quantity ?? 0) < 0 || (h.valueCents ?? 0) < 0);
  const exact = balanceCents !== null && securities.every((h) => h.valueCents !== null);
  const cash = exact ? balanceCents - sumOf(securities) : sumOf(positions);
  const listed = cash > 0 || (cash < 0 && borrowed) ? cash : 0;
  const held = sumOf(securities) + listed;
  const whole = Math.max(balanceCents ?? held, held);
  const share = (cents: Cents | null) =>
    cents === null || whole < 0 ? null : whole === 0 ? 0 : Math.round((100 * cents) / whole);
  const rows: HoldingRow[] = securities
    .sort(
      (a, b) =>
        (b.valueCents ?? -Infinity) - (a.valueCents ?? -Infinity) ||
        a.symbol.localeCompare(b.symbol),
    )
    .map((h) => ({
      symbol: h.symbol,
      quantity: quantityOf(h.quantity),
      valueCents: h.valueCents,
      sharePercent: share(h.valueCents),
      costBasisCents: h.costBasisCents,
      ...gainOf(h),
    }));
  if (listed === 0) return rows;
  return [
    ...rows,
    {
      symbol: null,
      quantity: null,
      valueCents: listed,
      sharePercent: share(listed),
      costBasisCents: null,
      gainCents: null,
      gainRatio: null,
    },
  ];
};
