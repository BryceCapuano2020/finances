import type { Account, Cents, Holding } from "@finances/core";

export interface RawAccount {
  kind: string;
  id: string;
  display_name: string | null;
  raw_type: string | null;
  net_value: { amount: number | null; currency: string | null } | null;
}

export interface RawPosition {
  instrument: { kind: string; symbol: string };
  units: string | null;
  price: string | null;
  cost_basis: string | null;
}

const SKIPPED_KINDS = new Set(["cash", "option", "future_option"]);

const toCents = (dollars: number): Cents => Math.round(dollars * 100);

export const mapAccount = (raw: RawAccount, now: string): Account => ({
  id: `snaptrade:${raw.id}`,
  source: "snaptrade",
  externalId: raw.id,
  name: raw.display_name || `Account ${raw.id}`,
  institution: "SnapTrade",
  type: "investment",
  subtype: raw.raw_type ?? "",
  balanceCents: toCents(raw.net_value?.amount ?? 0),
  updatedAt: now,
});

export const mapPositions = (accountId: string, positions: RawPosition[]): Holding[] => {
  const bySymbol = new Map<string, Holding>();
  for (const p of positions) {
    if (SKIPPED_KINDS.has(p.instrument.kind)) continue;
    const quantity = Number(p.units ?? 0);
    const valueCents = toCents(quantity * Number(p.price ?? 0));
    const costBasisCents = p.cost_basis === null ? null : toCents(quantity * Number(p.cost_basis));
    const prev = bySymbol.get(p.instrument.symbol);
    bySymbol.set(p.instrument.symbol, {
      accountId,
      symbol: p.instrument.symbol,
      quantity: (prev?.quantity ?? 0) + quantity,
      valueCents: (prev?.valueCents ?? 0) + valueCents,
      costBasisCents:
        prev === undefined
          ? costBasisCents
          : prev.costBasisCents === null || costBasisCents === null
            ? null
            : prev.costBasisCents + costBasisCents,
    });
  }
  return [...bySymbol.values()];
};
