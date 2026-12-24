import type { Holding } from "../domain.ts";

const held = (
  accountId: string,
  symbol: string,
  quantity: number,
  dollars: number,
  cost: number | null,
): Holding => ({
  accountId,
  symbol,
  quantity,
  valueCents: dollars * 100,
  costBasisCents: cost === null ? null : cost * 100,
});

export const demoHoldings = (): Holding[] => [
  held("brokerage", "VTI", 120, 38_000, 30_400),
  held("brokerage", "VXUS", 260, 17_900, null),
  held("brokerage", "BND", 75, 5_500, 5_920),
  held("ira", "VNQ", 150, 30_000, 20_000),
  held("ira", "VTI", 40, 12_500, 12_500),
  held("ira", "VXUS", 175, 12_000, null),
  held("ira", "BND", 37, 2_700, 3_000),
];
