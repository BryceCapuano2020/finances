import { daysBetween } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { median, SETTLES_PERCENT, within } from "./amounts.ts";
import { normalizePayee } from "./payee.ts";

export const STEADY_PERCENT = 10;
const RENAME_PERCENT = 5;
const RENAME_GAP_DAYS = 45;
const RENAME_DAY_SPREAD = 4;

const BANK_WORDS = new Set(
  "ppd ach ccd web id des indn co debit credit card pos purchase payment pmt direct dep deposit payroll online recurring transfer autopay bill".split(
    " ",
  ),
);
const SHARED_TEXT = /^(zelle|venmo|paypal|check|withdrawal|cash app|mobile)\b/;

/** One entry's worth of history: what was paid on each day. */
export interface Series {
  payee: string;
  name?: string | undefined;
  rows: Transaction[];
  days: { date: IsoDate; cents: number }[];
}

const amountsByDay = (rows: Transaction[]): Map<string, number[]> => {
  const days = new Map<string, number[]>();
  for (const t of rows) {
    // Deposits on one day are one paycheck; two charges stay two.
    const key = t.amountCents > 0 ? t.date : `${t.date}|${t.id}`;
    days.set(key, [...(days.get(key) ?? []), t.amountCents]);
  }
  return days;
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export const seriesOf = (payee: string, rows: Transaction[]): Series => {
  const days = [...amountsByDay(rows)];
  const usual = median(days.map(([, parts]) => sum(parts)));
  const regular = (parts: number[]) => {
    const total = sum(parts);
    if (within(total, usual, STEADY_PERCENT)) return total;
    const nearest =
      [...parts].sort((a, b) => Math.abs(a - usual) - Math.abs(b - usual))[0] ?? total;
    return within(nearest, usual, STEADY_PERCENT) ? nearest : total;
  };
  return {
    payee,
    rows,
    days: days.map(([key, parts]) => ({ date: key.slice(0, 10), cents: regular(parts) })),
  };
};

export const amountClusters = (series: Series): Series[] => {
  const clusters: Transaction[][] = [];
  const amountOf = new Map(series.days.map((d) => [d.date, d.cents]));
  const sizeOf = (t: Transaction) =>
    t.amountCents > 0 ? (amountOf.get(t.date) ?? t.amountCents) : t.amountCents;
  for (const t of series.rows) {
    const home = clusters.find((c) =>
      within(sizeOf(t), sizeOf(c[0] as Transaction), STEADY_PERCENT),
    );
    if (home) home.push(t);
    else clusters.push([t]);
  }
  return clusters.map((rows) => seriesOf(series.payee, rows));
};

const bankText = (t: Transaction): string => {
  const words = t.rawDescription
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !/\d/.test(w) && !BANK_WORDS.has(w));
  const text = normalizePayee(words.join(" "));
  return text.length >= 4 && !SHARED_TEXT.test(text) ? text : "";
};

const byNameAndText = (rows: Transaction[]): Transaction[][] => {
  const parent = new Map<string, string>();
  const root = (key: string): string => {
    const up = parent.get(key);
    if (up === undefined || up === key) return key;
    const top = root(up);
    parent.set(key, top);
    return top;
  };
  const join = (a: string, b: string) => {
    if (root(a) !== root(b)) parent.set(root(a), root(b));
  };
  const named: [string, Transaction][] = [];
  for (const t of rows) {
    const payee = normalizePayee(sourceMerchantOf(t));
    if (!payee) continue;
    const way = t.amountCents > 0 ? "in" : "out";
    const key = `${way}|${payee}`;
    named.push([key, t]);
    const text = bankText(t);
    if (text) join(key, `${way}|text|${text}`);
  }
  const names = [...new Set(named.map(([key]) => key))].sort();
  const usual = (name: string) =>
    median(named.filter(([key]) => key === name).map(([, t]) => t.amountCents));
  for (const key of names.filter((k) => k.startsWith("in|"))) {
    const shorter = names.find((other) => other !== key && key.startsWith(`${other} `));
    if (shorter && within(usual(key), usual(shorter), SETTLES_PERCENT)) join(key, shorter);
  }
  const groups = new Map<string, Transaction[]>();
  for (const [key, t] of named) {
    const group = groups.get(root(key));
    if (group) group.push(t);
    else groups.set(root(key), [t]);
  }
  return [...groups.values()];
};

const renamedInto = (old: Transaction[], next: Transaction[]): boolean => {
  const [last, first] = [old.at(-1) as Transaction, next[0] as Transaction];
  const gap = daysBetween(last.date, first.date);
  const size = (rows: Transaction[]) => median(rows.map((t) => t.amountCents));
  const day = (t: Transaction) => Number(t.date.slice(8));
  const apart = Math.abs(day(last) - day(first));
  return (
    gap > 0 &&
    gap <= RENAME_GAP_DAYS &&
    last.categoryId !== null &&
    last.categoryId === first.categoryId &&
    last.accountId === first.accountId &&
    Math.sign(last.amountCents) === Math.sign(first.amountCents) &&
    within(size(next), size(old), RENAME_PERCENT) &&
    Math.min(apart, 31 - apart) <= RENAME_DAY_SPREAD
  );
};

export const ONE_AT_A_TIME = /\brent\b|mortgage/i;
const COPY_DAYS = 1;
const HOME_CHARGES = 3;
const HOME_CHARGES_THAT_NAME_IT = 4;

export const withoutCopies = (rows: Transaction[], closest = 0): Transaction[] =>
  rows.filter(
    (t, i) =>
      !rows.slice(i + 1).some((o) => {
        const apart = daysBetween(t.date, o.date);
        return o.amountCents === t.amountCents && apart >= closest && apart <= COPY_DAYS;
      }),
  );

const nameOfHome = (all: Transaction[]): Transaction => {
  const rows = all.slice(-HOME_CHARGES_THAT_NAME_IT);
  const merchantOf = (t: Transaction) => normalizePayee(sourceMerchantOf(t));
  const names = [...new Set(rows.map(merchantOf))];
  const words = (text: string) =>
    ` ${text
      .toLowerCase()
      .split(/[^\p{L}]+/u)
      .join(" ")
      .trim()} `;
  const said = rows.map((t) => {
    const text = words(t.rawDescription);
    return { by: merchantOf(t), about: names.filter((name) => text.includes(words(name))) };
  });
  const carriers = new Set(
    said.filter((s) => s.about.length && !s.about.includes(s.by)).map((s) => s.by),
  );
  const score = (name: string) =>
    (carriers.has(name) ? 0 : rows.length) + said.filter((s) => s.about.includes(name)).length;
  const [best] = [...names].sort((a, b) => score(b) - score(a));
  return rows.findLast((t) => merchantOf(t) === best) as Transaction;
};

const oneAmountEach = (rows: Transaction[]): Transaction[][] => {
  const amounts: Transaction[][] = [];
  for (const t of rows) {
    const own = amounts.find((a) =>
      within(t.amountCents, (a[0] as Transaction).amountCents, STEADY_PERCENT),
    );
    if (own) own.push(t);
    else amounts.push([t]);
  }
  return amounts;
};

const isBesideTheRent = (own: Transaction[], all: Transaction[][]): boolean => {
  const [few, last] = [own.length < HOME_CHARGES, own.at(-1) as Transaction];
  return (
    few &&
    all.some(
      (other) =>
        other.length >= HOME_CHARGES &&
        other[0]?.categoryId === last.categoryId &&
        (other.at(-1) as Transaction).date > last.date,
    )
  );
};

export const homeSeries = (
  rows: Transaction[],
  categories: Map<string, { name: string }>,
): { homes: Series[]; rest: Transaction[] } => {
  const home = (t: Transaction) =>
    t.amountCents < 0 && ONE_AT_A_TIME.test(categories.get(t.categoryId ?? "")?.name ?? "");
  const amounts = oneAmountEach(rows.filter(home)).map((own) => withoutCopies(own));
  const homes = amounts
    .filter((own) => !isBesideTheRent(own, amounts))
    .map((own) => {
      const named = nameOfHome(own);
      return { ...seriesOf(normalizePayee(sourceMerchantOf(named)), own), name: named.merchant };
    });
  return { homes, rest: rows.filter((t) => !home(t)) };
};

/** Rows sorted by date, grouped by direction and by payer: its name, its bank text or a rename. */
export const groupSeries = (rows: Transaction[]): Series[] => {
  const groups = byNameAndText(rows).sort((a, b) =>
    (a[0] as Transaction).date.localeCompare((b[0] as Transaction).date),
  );
  const joined: Transaction[][] = [];
  for (const group of groups) {
    const at = joined.findIndex((old) => old.length > 1 && renamedInto(old, group));
    if (at < 0) joined.push(group);
    else joined[at] = [...(joined[at] as Transaction[]), ...group];
  }
  return joined.map((group) =>
    seriesOf(normalizePayee(sourceMerchantOf(group.at(-1) as Transaction)), group),
  );
};
