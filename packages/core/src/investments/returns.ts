import { addDays } from "../dates.ts";
import type { Account, Cents, DatedBalance, InvestmentFlow, IsoDate } from "../domain.ts";
import { carriedTotal } from "./carry.ts";
import type { Return } from "./chain.ts";
import { contributionsSummary } from "./contributions.ts";
import type { InvestmentInput } from "./performance.ts";
import { timeWeightedReturn } from "./twr.ts";

export const FLOW_HISTORY_DAYS = 730;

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

const flowsFetchedFrom = (balances: DatedBalance[], flows: InvestmentFlow[]): IsoDate => {
  const latest = balanceDate(balances, "9999-12-31");
  return [addDays(latest, -FLOW_HISTORY_DAYS), ...flows.map((f) => f.date)].sort()[0] as IsoDate;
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
  const fed = flows.length > 0 || input.heldAccountIds.includes(account.id);
  const fetched = fed && firstDate ? flowsFetchedFrom(balances, flows) : null;
  const known = firstDate !== null && fetched !== null && fetched <= to;
  const startDate = known && fetched > firstDate ? fetched : firstDate;
  const valueCents = balances.some((b) => b.date > to)
    ? carriedTotal(balances, to)
    : account.balanceCents;
  const startValueCents = startDate === null ? null : carriedTotal(balances, startDate);
  if (flows.length === 0 && valueCents === 0 && !startValueCents)
    return empty(account.id, startDate);
  const valueChangeCents = startValueCents === null ? null : valueCents - startValueCents;
  const netContributionsCents =
    known && startDate
      ? contributionsSummary(flows, addDays(balanceDate(balances, startDate), 1), to).netCents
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
    twr: known && startDate ? timeWeightedReturn(balances, flows, startDate, to) : null,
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
