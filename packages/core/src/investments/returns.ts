import { addDays } from "../dates.ts";
import type { Account, Cents, DatedBalance, InvestmentFlow, IsoDate } from "../domain.ts";
import { smoothDips } from "../networth/smooth.ts";
import { movedIn, newMoney, oneSidedMoves, returnFlows } from "./arrivals.ts";
import { carriedTotal } from "./carry.ts";
import type { Return } from "./chain.ts";
import { contributionsSummary } from "./contributions.ts";
import type { InvestmentInput } from "./performance.ts";
import { timeWeightedReturn } from "./twr.ts";

const UNREAD_DAYS_ALLOWED = 7;

export interface ReturnFigures {
  startValueCents: Cents | null;
  valueCents: Cents | null;
  valueChangeCents: Cents | null;
  netContributionsCents: Cents | null;
  marketChangeCents: Cents | null;
}

export interface AccountReturn extends ReturnFigures {
  accountId: string;
  startDate: IsoDate | null;
  twr: Return | null;
  asOf: IsoDate;
  /** Today's balance, whatever day the other figures end. */
  balanceCents: Cents;
}

export interface InvestmentReturns {
  accounts: AccountReturn[];
  /** Whether every account with history has its deposits, so the total has a return. */
  depositsKnown: boolean;
  /** The deposits and withdrawals the accounts count, and the receiving end of each move. */
  paidIn: InvestmentFlow[];
  /** The receiving ends among them that no account row counts. */
  received: InvestmentFlow[];
  /** Every account counted to one day, the earliest any of them was read, so rows add up. */
  portfolio: ReturnFigures & { asOf: IsoDate; accounts: AccountReturn[] };
}

const startOf = (balances: DatedBalance[], from: IsoDate, to: IsoDate): IsoDate | null => {
  const [first] = balances
    .filter((b) => b.balanceCents > 0)
    .map((b) => b.date)
    .sort();
  if (!first || first > to) return null;
  return first > from ? first : from;
};

const balanceDate = (balances: DatedBalance[], date: IsoDate): IsoDate =>
  balances.reduce((latest, b) => (b.date <= date && b.date > latest ? b.date : latest), "");

const knownStart = (
  balances: DatedBalance[],
  firstDate: IsoDate,
  since: IsoDate,
  to: IsoDate,
): IsoDate | null => {
  const earliest = addDays(since, -1);
  const date = since > firstDate ? since : firstDate;
  const covered =
    balanceDate(balances, date) >= earliest
      ? date
      : balances
          .map((b) => b.date)
          .filter((d) => d >= earliest)
          .sort()[0];
  return covered !== undefined && covered <= to ? covered : null;
};

const endDateOf = (account: Account, balances: DatedBalance[], to: IsoDate): IsoDate => {
  if (balances.some((b) => b.date > to)) return balanceDate(balances, to);
  const seen = [balanceDate(balances, "9999-12-31"), account.updatedAt.slice(0, 10)].sort();
  const latest = seen[1] as IsoDate;
  return latest < to ? latest : to;
};

const empty = (
  accountId: string,
  startDate: IsoDate | null,
  asOf: IsoDate,
  balanceCents: Cents,
): AccountReturn => ({
  balanceCents,
  asOf,
  accountId,
  startDate,
  startValueCents: 0,
  valueCents: 0,
  valueChangeCents: 0,
  netContributionsCents: 0,
  marketChangeCents: 0,
  twr: null,
});

// Money first seen after the shared day is unknown on it. Zero would drop it from the total.
const unseen = (accountId: string, asOf: IsoDate, balanceCents: Cents): AccountReturn => ({
  balanceCents,
  accountId,
  asOf,
  startDate: null,
  startValueCents: null,
  valueCents: null,
  valueChangeCents: null,
  netContributionsCents: null,
  marketChangeCents: null,
  twr: null,
});

const balancesOf = (accountId: string, balances: DatedBalance[]): DatedBalance[] =>
  smoothDips(
    balances.filter((b) => b.accountId === accountId).sort((a, b) => a.date.localeCompare(b.date)),
  );

const accountReturn = (
  account: Account,
  input: InvestmentInput,
  from: IsoDate,
  to: IsoDate,
  until?: IsoDate,
): { row: AccountReturn; paidIn: InvestmentFlow[] } => {
  const balances = balancesOf(account.id, input.balances);
  const flows = newMoney(
    balances,
    input.flows.filter((f) => f.accountId === account.id),
  );
  const checkedOn = account.depositsCheckedOn;
  const current = checkedOn !== undefined && to <= addDays(checkedOn, UNREAD_DAYS_ALLOWED);
  const readTo = current ? endDateOf(account, balances, checkedOn < to ? checkedOn : to) : "";
  const asOf = until ?? (readTo || to);
  const [firstFunded] = balances.filter((b) => b.balanceCents > 0);
  if (until && firstFunded && firstFunded.date > until && firstFunded.date <= to)
    return { row: unseen(account.id, asOf, account.balanceCents), paidIn: [] };
  const firstDate = startOf(balances, from, asOf);
  const since = account.depositsKnownSince;
  const known = firstDate && since ? knownStart(balances, firstDate, since, asOf) : null;
  const startDate = known ?? firstDate;
  const valueCents = balances.some((b) => b.date > asOf)
    ? carriedTotal(balances, asOf)
    : account.balanceCents;
  const startValueCents = startDate === null ? null : carriedTotal(balances, startDate);
  if (flows.length === 0 && valueCents === 0 && !startValueCents)
    return { row: empty(account.id, startDate, until ?? to, account.balanceCents), paidIn: [] };
  const valueChangeCents = startValueCents === null ? null : valueCents - startValueCents;
  const counted = current ? known : null;
  const opened = counted ? addDays(balanceDate(balances, counted), 1) : "";
  const closed = endDateOf(account, balances, asOf);
  const paidIn = counted ? flows.filter((f) => f.date >= opened && f.date <= closed) : [];
  const netContributionsCents = counted
    ? contributionsSummary(paidIn, opened, closed).netCents
    : null;
  const row = {
    accountId: account.id,
    startDate,
    startValueCents,
    valueCents,
    valueChangeCents,
    netContributionsCents,
    marketChangeCents:
      valueChangeCents === null || netContributionsCents === null
        ? null
        : valueChangeCents - netContributionsCents,
    twr: counted ? timeWeightedReturn(balances, flows, counted, asOf) : null,
    asOf,
    balanceCents: account.balanceCents,
  };
  return { row, paidIn };
};

const total = (values: (Cents | null)[]): Cents | null =>
  values.reduce<Cents | null>(
    (sum, value) => (sum === null || value === null ? null : sum + value),
    0,
  );

/** Whether every account's deposits are known from the first day the total has it. */
const coversRange = (input: InvestmentInput, from: IsoDate): boolean =>
  input.accounts.every((account) => {
    const [first] = input.balances
      .filter((b) => b.accountId === account.id && b.balanceCents > 0)
      .map((b) => b.date)
      .sort();
    const since = account.depositsKnownSince;
    return !first || (since !== undefined && since <= (first > from ? first : from));
  });

export const totalReturns = (rows: ReturnFigures[]): ReturnFigures => ({
  startValueCents: total(rows.map((r) => r.startValueCents)),
  valueCents: total(rows.map((r) => r.valueCents)),
  valueChangeCents: total(rows.map((r) => r.valueChangeCents)),
  netContributionsCents: total(rows.map((r) => r.netContributionsCents)),
  marketChangeCents: total(rows.map((r) => r.marketChangeCents)),
});

export const investmentReturns = (
  input: InvestmentInput,
  from: IsoDate,
  to: IsoDate,
): InvestmentReturns => {
  const accounts = input.accounts.map((a) => accountReturn(a, input, from, to).row);
  const [asOf = to] = accounts.map((a) => a.asOf).sort();
  const shared = input.accounts.map((a) => accountReturn(a, input, from, to, asOf));
  const together = shared.map((s) => s.row);
  const counted = shared.flatMap((s) => s.paidIn);
  const received = movedIn(input.balances, input.flows, from).filter(
    (deposit) =>
      !counted.includes(deposit) &&
      counted.some((f) => f.accountId !== deposit.accountId && f.amountCents < 0),
  );
  // A move its banks did not report would read as a gain or a loss on the account it touched.
  const readings = new Map<IsoDate, ReturnType<typeof returnFlows>>();
  // Rows read a short dip as their values do, even one still open on their last day.
  const smoothed = input.accounts.flatMap((a) => balancesOf(a.id, input.balances));
  const movedBy = (day: IsoDate) => {
    if (!readings.has(day)) readings.set(day, returnFlows(smoothed, input.flows, from, day));
    return readings.get(day);
  };
  const halfTold = new Map<IsoDate, Set<string>>();
  const oneSidedBy = (day: IsoDate) => {
    const found =
      halfTold.get(day) ?? oneSidedMoves(input.balances, input.flows, from, day).concerned;
    halfTold.set(day, found);
    return found;
  };
  const readable = (row: AccountReturn): AccountReturn => {
    const moved = movedBy(row.asOf);
    if (!moved || moved.some((f) => f.unreported && f.accountId === row.accountId))
      return { ...row, netContributionsCents: null, marketChangeCents: null, twr: null };
    return oneSidedBy(row.asOf).has(row.accountId) ? { ...row, netContributionsCents: null } : row;
  };
  const rows = together.map(readable);
  // One account's deposits missing or late leaves every deposit figure of the total unknown.
  const depositsKnown =
    coversRange(input, from) &&
    together.every((a) => a.startDate === null || a.netContributionsCents !== null);
  return {
    accounts: accounts.map(readable),
    depositsKnown,
    paidIn: [...counted, ...received],
    received,
    portfolio: {
      ...totalReturns(rows),
      ...(depositsKnown ? {} : { netContributionsCents: null, marketChangeCents: null }),
      asOf,
      accounts: rows,
    },
  };
};
