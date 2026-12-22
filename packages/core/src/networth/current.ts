import type { Account, Cents } from "../domain.ts";

/** Net worth now. Closed and hidden accounts are out. */
export const currentNetWorth = (accounts: Account[]): Cents =>
  accounts.filter((a) => !a.closedOn && !a.hidden).reduce((sum, a) => sum + a.balanceCents, 0);
