import type { Holding } from "../domain.ts";

const held = (symbol: string, quantity: number, dollars: number): Holding => ({
  accountId: "brokerage",
  symbol,
  quantity,
  valueCents: dollars * 100,
  costBasisCents: null,
});

export const demoHoldings = (): Holding[] => [
  held("VTI", 120, 38_000),
  held("VXUS", 260, 17_900),
  held("BND", 75, 5_500),
];
