import { accountDisplayName } from "../accounts/name.ts";
import { addDays, daysBetween } from "../dates.ts";
import type { Account, Cents, IsoDate } from "../domain.ts";
import { apportionShown, type ViewOptions } from "../views/rounding.ts";
import type { InvestmentPerformance } from "./performance.ts";
import type { AccountReturn } from "./returns.ts";

const MIN_HISTORY_DAYS = 30;

const apportionKnown = (values: (Cents | null)[], whole: boolean) => {
  const shown = apportionShown(
    values.filter((v) => v !== null),
    whole,
  );
  return values.map((v) => (v === null ? null : (shown.shift() as Cents)));
};

export const accountReturnRows = (
  returns: AccountReturn[],
  accounts: Account[],
  { whole = true }: ViewOptions = {},
) => {
  const balances = apportionShown(
    returns.map((r) => r.balanceCents),
    whole,
  );
  const market = apportionKnown(
    returns.map((r) => r.marketChangeCents),
    whole,
  );
  return returns
    .map((r, i) => {
      const account = accounts.find((a) => a.id === r.accountId);
      return {
        ...r,
        name: account ? accountDisplayName(account) : r.accountId,
        shownBalanceCents: balances[i] ?? r.balanceCents,
        shownMarketChangeCents: market[i] ?? null,
      };
    })
    .sort((a, b) => b.balanceCents - a.balanceCents || a.name.localeCompare(b.name));
};

export const shownRangeStart = (startDate: IsoDate | null, from: IsoDate): IsoDate | null =>
  startDate !== null && startDate > addDays(from, 1) ? startDate : null;

export const returnParts = (
  { valueChangeCents, marketChangeCents, netContributionsCents }: AccountReturn,
  { whole = true }: ViewOptions = {},
) => {
  if (marketChangeCents === null || netContributionsCents === null)
    return { valueChangeCents, marketChangeCents, netContributionsCents };
  const [market = 0, paidIn = 0] = apportionShown(
    [marketChangeCents, netContributionsCents],
    whole,
  );
  return {
    valueChangeCents: market + paidIn,
    marketChangeCents: market,
    netContributionsCents: paidIn,
  };
};

export const performanceVisible = (
  portfolioValueCents: Cents,
  points: { date: IsoDate; valueCents: Cents }[] | undefined,
): boolean => {
  const first = points?.find((p) => p.valueCents > 0);
  const last = points?.at(-1);
  return (
    portfolioValueCents > 0 &&
    !!first &&
    !!last &&
    daysBetween(first.date, last.date) >= MIN_HISTORY_DAYS
  );
};

export const returnSectionShown = (row: AccountReturn): boolean =>
  row.valueChangeCents !== null &&
  row.startDate !== null &&
  daysBetween(row.startDate, row.asOf) >= MIN_HISTORY_DAYS;

// Figures that end today or yesterday need no date beside them.
export const shownRangeEnd = (asOf: IsoDate, today: IsoDate): IsoDate | null =>
  asOf < addDays(today, -1) ? asOf : null;

const firstByName = (accounts: Account[]) => {
  const [first, ...rest] = accounts
    .map((a) => ({ id: a.id, name: accountDisplayName(a) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return first ? { ...first, others: rest.length } : null;
};

export const missingAmong = (accounts: Account[], stale: ReadonlySet<string>) =>
  firstByName(accounts.filter((a) => a.balanceMissing === "stale" && stale.has(a.id)));

export const waitingOnBank = (
  { asOf, ownAccounts }: Pick<InvestmentPerformance, "asOf" | "ownAccounts">,
  accounts: Account[],
  today: IsoDate,
) => {
  const behind = accounts.flatMap((account) => {
    if (account.balanceMissing !== "stale" || account.closedOn) return [];
    const own = ownAccounts.find((r) => r.accountId === account.id);
    return own && shownRangeEnd(own.asOf, today) ? [{ account, end: own.asOf }] : [];
  });
  if (!behind.some((b) => b.end === asOf)) return null;
  return firstByName(behind.map((b) => b.account));
};
