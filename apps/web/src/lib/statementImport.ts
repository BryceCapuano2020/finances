import { type Account, owedStatement, type ParsedStatement, tieOut } from "@finances/core";

export const importableAccounts = (accounts: Account[]): Account[] =>
  accounts.filter((a) => (a.source === "manual" || a.source === "monarch") && !a.closedOn);

export const isOwed = (account: Account): boolean =>
  account.type === "credit" || account.type === "loan";

const sumOf = (parsed: ParsedStatement): number =>
  parsed.rows.reduce((total, r) => total + r.amount_cents, 0);

export const openingFor = (parsed: ParsedStatement, owed: boolean): number | null =>
  parsed.closingCents === null
    ? null
    : owed
      ? parsed.closingCents + sumOf(parsed)
      : parsed.closingCents - sumOf(parsed);

export const statementDifference = (
  parsed: ParsedStatement,
  openingCents: number,
  closingCents: number,
  owed: boolean,
): number => {
  const statement = {
    accountId: "",
    start: parsed.start,
    end: parsed.end,
    openingCents,
    closingCents,
    transactions: parsed.rows.map((r) => ({
      date: r.date,
      amountCents: r.amount_cents,
      description: r.description,
    })),
  };
  return tieOut(owed ? owedStatement(statement) : statement).differenceCents;
};
