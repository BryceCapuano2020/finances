import type { Transaction } from "./merchant.ts";

export const recentByDate = (transactions: Transaction[], count: number): Transaction[] =>
  [...transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, count);
