import { addDays } from "../dates.ts";
import type { Account, Cents, DatedBalance, IsoDate } from "../domain.ts";
import { carriedTotal } from "./carry.ts";
import type { Return } from "./chain.ts";
import { contributionsSummary } from "./contributions.ts";
import type { InvestmentInput } from "./performance.ts";
import { timeWeightedReturn } from "./twr.ts";

export interface ReturnFigures {
  startValueCents: Cents | null;
  valueCents: Cents;
  valueChangeCents: Cents | null;
  netContributionsCents: Cents | null;
  marketChangeCents: Cents | null;
}

export interface AccountReturn extends ReturnFigures {
  accountId: string;
  startDate: IsoDate | null;
  twr: Return | null;
}

export interface InvestmentReturns {
  accounts: AccountReturn[];
  portfolio: ReturnFigures;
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

const empty = (accountId: string, startDate: IsoDate | null): AccountReturn => ({
  accountId,
  startDate,
  startValueCents: 0,
  valueCents: 0,
  valueChangeCents: 0,
  netContributionsCents: 0,
  marketChangeCents: 0,
  twr: null,
});

const accountReturn = (
  account: Account,
  input: InvestmentInput,
  from: IsoDate,
  to: IsoDate,
): AccountReturn => {
  const balances = input.balances.filter((b) => b.accountId === account.id);
  const flows = input.flows.filter((f) => f.accountId === account.id);
  const firstDate = startOf(balances, from, to);
  const since = account.depositsKnownSince;
  const known = firstDate && since ? knownStart(balances, firstDate, since, to) : null;
  const startDate = known ?? firstDate;
  const valueCents = balances.some((b) => b.date > to)
    ? carriedTotal(balances, to)
    : account.balanceCents;
  const startValueCents = startDate === null ? null : carriedTotal(balances, startDate);
  if (flows.length === 0 && valueCents === 0 && !startValueCents)
    return empty(account.id, startDate);
  const valueChangeCents = startValueCents === null ? null : valueCents - startValueCents;
  const netContributionsCents = known
    ? contributionsSummary(flows, addDays(balanceDate(balances, known), 1), to).netCents
    : null;
  return {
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
    twr: known ? timeWeightedReturn(balances, flows, known, to) : null,
  };
};

const total = (values: (Cents | null)[]): Cents | null =>
  values.reduce<Cents | null>(
    (sum, value) => (sum === null || value === null ? null : sum + value),
    0,
  );

export const totalReturns = (rows: ReturnFigures[]): ReturnFigures => ({
  startValueCents: total(rows.map((r) => r.startValueCents)),
  valueCents: rows.reduce((sum, r) => sum + r.valueCents, 0),
  valueChangeCents: total(rows.map((r) => r.valueChangeCents)),
  netContributionsCents: total(rows.map((r) => r.netContributionsCents)),
  marketChangeCents: total(rows.map((r) => r.marketChangeCents)),
});

export const investmentReturns = (
  input: InvestmentInput,
  from: IsoDate,
  to: IsoDate,
): InvestmentReturns => {
  const accounts = input.accounts.map((a) => accountReturn(a, input, from, to));
  return { accounts, portfolio: totalReturns(accounts) };
};
