import type { Cents, IsoDate } from "../domain.ts";
import type { AccountTieOut } from "./types.ts";

export interface TieOutInput {
  account: string;
  since: IsoDate;
  ledger_cents: Cents;
  bank_cents: Cents;
  rows: { date: IsoDate; amount_cents: Cents; pending: boolean }[];
}

const total = (rows: { amount_cents: Cents }[]) => rows.reduce((sum, r) => sum + r.amount_cents, 0);

export const accountTieOut = (input: TieOutInput): AccountTieOut => {
  const later = input.rows.filter((r) => r.date > input.since);
  const pending_cents = total(later.filter((r) => r.pending));
  const gap = input.bank_cents - input.ledger_cents - total(later.filter((r) => !r.pending));
  const ties = gap === 0 || gap === pending_cents;
  return { account: input.account, ties, difference_cents: ties ? 0 : gap, pending_cents };
};
