import type { Transaction } from "@finances/core";

export const recentByDate = (transactions: Transaction[], count: number): Transaction[] =>
  [...transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, count);
