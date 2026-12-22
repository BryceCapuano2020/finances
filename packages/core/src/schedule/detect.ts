import { daysBetween } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { median, within } from "./amounts.ts";
import { cycleDays } from "./cadence.ts";
import { fitCadence } from "./fit.ts";
import { normalizePayee } from "./payee.ts";
import type { ScheduleEntry } from "./types.ts";

export const STEADY_PERCENT = 10;
const BILL_CODE = /^(RENT_AND_UTILITIES|LOAN_PAYMENTS|GENERAL_SERVICES_INSURANCE)/;
const INCOME_CODE = /^INCOME_/;
const NOT_PAY_CODE = /^(TRANSFER_IN_|INCOME_(INTEREST|DIVIDENDS))/;
const LARGEST_SUBSCRIPTION_CENTS = 10_000;

/** One entry's worth of history: what was paid on each day. */
export interface Series {
  payee: string;
  rows: Transaction[];
  days: { date: IsoDate; cents: number }[];
}

const seriesOf = (payee: string, rows: Transaction[]): Series => {
  const days = new Map<string, number>();
  for (const t of rows) {
    // Deposits on one day are one paycheck; two charges stay two.
    const key = t.amountCents > 0 ? t.date : `${t.date}|${t.id}`;
    days.set(key, (days.get(key) ?? 0) + t.amountCents);
  }
  return { payee, rows, days: [...days].map(([k, cents]) => ({ date: k.slice(0, 10), cents })) };
};

export const amountClusters = (series: Series): Series[] => {
  const clusters: Transaction[][] = [];
  const amountOf = new Map(series.days.map((d) => [d.date, d.cents]));
  for (const t of series.rows) {
    const cents = t.amountCents > 0 ? (amountOf.get(t.date) ?? 0) : t.amountCents;
    const home = clusters.find((c) => {
      const [head] = c as [Transaction];
      const other = head.amountCents > 0 ? (amountOf.get(head.date) ?? 0) : head.amountCents;
      return within(cents, other, STEADY_PERCENT);
    });
    if (home) home.push(t);
    else clusters.push([t]);
  }
  return clusters.map((rows) => seriesOf(series.payee, rows));
};

/** Rows sorted by date, grouped by payer and direction. */
export const groupSeries = (rows: Transaction[]): Series[] => {
  const groups = new Map<string, Transaction[]>();
  for (const t of rows) {
    const payee = normalizePayee(sourceMerchantOf(t));
    if (!payee) continue;
    const key = `${t.amountCents > 0 ? "in" : "out"}|${payee}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups].map(([key, group]) => seriesOf(key.slice(key.indexOf("|") + 1), group));
};

export const kindOf = (typical: number, steady: boolean, code: string): ScheduleEntry["kind"] => {
  if (typical > 0) return "paycheck";
  const small = Math.abs(typical) < LARGEST_SUBSCRIPTION_CENTS;
  return steady && small && !BILL_CODE.test(code) ? "subscription" : "bill";
};

const entryOf = (
  series: Series,
  today: IsoDate,
  billCategories: Set<string>,
): ScheduleEntry | null => {
  const dates = series.days.map((d) => d.date);
  const fit = dates.length > 1 ? fitCadence(dates, (series.days[0]?.cents ?? 0) > 0) : null;
  const latest = series.rows.at(-1);
  const lastDate = series.days.at(-1)?.date;
  if (!fit || !latest || !lastDate) return null;
  const typical = median(series.days.map((d) => d.cents));
  const odd = series.days.filter((d) => !within(d.cents, typical, STEADY_PERCENT)).length;
  // One bonus does not make a salary vary.
  const steady = odd <= (typical > 0 && series.days.length >= 4 ? 1 : 0);
  const code = latest.providerCategory ?? "";
  const income = typical > 0;
  const known =
    (income ? INCOME_CODE : BILL_CODE).test(code) || billCategories.has(latest.categoryId ?? "");
  const recent = daysBetween(lastDate, today) <= cycleDays(fit.cadence) * 1.5;
  const notPay = income && NOT_PAY_CODE.test(code);
  return {
    id: "",
    kind: kindOf(typical, steady, code),
    name: latest.merchant,
    payees: [...new Set(series.rows.map(sourceMerchantOf))],
    categoryId: latest.categoryId,
    accountId: latest.accountId,
    amountCents: typical,
    amountVaries: !steady,
    cadence: fit.cadence,
    anchor: fit.next,
    endsOn: null,
    state: "suggested",
    strength: (steady || known) && recent && !notPay ? "strong" : "weak",
    dismissedEdits: [],
  };
};

/** One entry per payer, or one per amount when each amount has a rhythm of its own. */
export const detect = (
  series: Series,
  today: IsoDate,
  billCategories: Set<string>,
): ScheduleEntry[] => {
  const whole = entryOf(series, today, billCategories);
  if (whole && !whole.amountVaries) return [whole];
  const clusters = amountClusters(series);
  const parts = clusters
    .map((cluster) => entryOf(cluster, today, billCategories))
    .filter((e) => e !== null);
  if (whole && parts.length < clusters.length) return [whole];
  return parts.length > 0 || !whole ? parts : [whole];
};
