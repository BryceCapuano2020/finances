import type { Account, Cents, DatedBalance, IsoDate } from "../domain.ts";
import { carriedTotal } from "./carry.ts";
import type { InvestmentInput } from "./performance.ts";
import type { AccountReturn } from "./returns.ts";

export const wholesSeen = (
  links: { id: string; whole: string }[],
  seen: readonly string[],
): Set<string> => {
  const has = new Set(seen);
  const cut = new Set(links.filter((l) => !has.has(l.id)).map((l) => l.whole));
  return new Set(links.map((l) => l.whole).filter((id) => !cut.has(id)));
};

export const formerInRange = ({ former = [] }: InvestmentInput, from: IsoDate): Account[] =>
  former.filter((a) => (a.closedOn ?? "") > from);

export const formerValueOn = (input: InvestmentInput, from: IsoDate, day: IsoDate): Cents => {
  const open = new Set(
    formerInRange(input, from)
      .filter((a) => (a.closedOn ?? "") > day)
      .map((a) => a.id),
  );
  return carriedTotal(
    (input.formerBalances ?? []).filter((b) => open.has(b.accountId)),
    day,
  );
};

export const startCountedForParts = (
  input: InvestmentInput,
  rows: AccountReturn[],
  from: IsoDate,
): Cents => {
  const { accounts, balances, formerBalances = [] } = input;
  const startOf = new Map(rows.map((r) => [r.accountId, r.startDate]));
  const gone = formerInRange(input, from).map((whole) => {
    const own = formerBalances
      .filter((b: DatedBalance) => b.accountId === whole.id)
      .sort((a, b) => a.date.localeCompare(b.date));
    const day = own.findLast((b) => b.date <= from)?.date ?? own[0]?.date;
    if (day) startOf.set(whole.id, day);
    return day ? carriedTotal(own, day) : 0;
  });
  const late = accounts.filter((part) => {
    const start = part.partOf && startOf.get(part.partOf);
    return (
      start &&
      (part.partOn ?? "") > start &&
      balances.some((b) => b.accountId === part.id && b.date === part.partOn) &&
      rows.some((r) => r.accountId === part.id && r.startDate !== null)
    );
  });
  const counted = late.reduce((sum, a) => sum + (a.partCents ?? 0), 0);
  return counted - gone.reduce((sum, cents) => sum + cents, 0);
};
