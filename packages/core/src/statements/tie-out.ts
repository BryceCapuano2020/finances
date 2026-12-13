import type { Statement, StatementTransaction, TieOutHint, TieOutResult } from "./types.ts";

export const owedStatement = (statement: Statement): Statement => ({
  ...statement,
  openingCents: -statement.openingCents,
  closingCents: -statement.closingCents,
});

const hintsFor = (difference: number, transactions: StatementTransaction[]): TieOutHint[] =>
  transactions.flatMap(({ amountCents, description }): TieOutHint[] => {
    const hints: TieOutHint[] = [];
    if (difference === -amountCents) hints.push({ kind: "duplicate-row", description });
    if (difference === -2 * amountCents) hints.push({ kind: "flipped-sign", description });
    return hints;
  });

const uniqueHints = (hints: TieOutHint[]): TieOutHint[] =>
  hints.filter(
    (hint, i) =>
      hints.findIndex((h) => h.kind === hint.kind && h.description === hint.description) === i,
  );

export const tieOut = (statement: Statement): TieOutResult => {
  const sum = statement.transactions.reduce((total, t) => total + t.amountCents, 0);
  const differenceCents = statement.closingCents - statement.openingCents - sum;
  if (differenceCents === 0) return { ties: true, differenceCents, hints: [] };
  const hints = uniqueHints(hintsFor(differenceCents, statement.transactions));
  return { ties: false, differenceCents, hints };
};
