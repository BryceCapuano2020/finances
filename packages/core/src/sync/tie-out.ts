import type { Cents, IsoDate } from "../domain.ts";
import { tieOut } from "../statements/tie-out.ts";
import type { AccountTieOut } from "./types.ts";

export interface TieOutInput {
  account: string;
  since: IsoDate;
  ledger_cents: Cents;
  bank_cents: Cents;
  rows: { date: IsoDate; amount_cents: Cents; pending: boolean }[];
}

export const accountTieOut = (input: TieOutInput): AccountTieOut => {
  const later = input.rows.filter((r) => r.date > input.since && !r.pending);
  const result = tieOut({
    accountId: input.account,
    start: input.since,
    end: input.since,
    openingCents: input.ledger_cents,
    closingCents: input.bank_cents,
    transactions: later.map((r) => ({
      date: r.date,
      amountCents: r.amount_cents,
      description: "",
    })),
  });
  return { account: input.account, ties: result.ties, difference_cents: result.differenceCents };
};
