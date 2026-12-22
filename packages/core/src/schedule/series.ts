import type { IsoDate, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { median, SETTLES_PERCENT, within } from "./amounts.ts";
import { daysApart } from "./days.ts";
import { normalizePayee } from "./payee.ts";
import { tookOver } from "./payers.ts";
import { rhythmOf } from "./rhythm.ts";

export const STEADY_PERCENT = 10;
const RENAME_PERCENT = 5;
const SAME_AMOUNT_PERCENT = 10;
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

const MOST_REMEMBERED = 20_000;
const remembered = new Map<string, string>();

export const bankText = (t: Transaction): string => {
  const known = remembered.get(t.rawDescription);
  if (known !== undefined) return known;
  if (remembered.size >= MOST_REMEMBERED) remembered.clear();
  const text = textIn(t.rawDescription);
  remembered.set(t.rawDescription, text);
  return text;
};

const textIn = (description: string): string => {
  const words = description
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !/\d/.test(w) && !BANK_WORDS.has(w));
  const text = normalizePayee(words.join(" "));
  return text.length >= 4 && !SHARED_TEXT.test(text) ? text : "";
};

const BOUNDARY_DATES = 4;

export const oneRhythm = (earlier: Transaction[], later: Transaction[]): boolean => {
  const dates = (rows: Transaction[]) => [...new Set(rows.map((t) => t.date))].sort();
  const around = [
    ...dates(earlier).slice(-BOUNDARY_DATES),
    ...dates(later).slice(0, BOUNDARY_DATES),
  ];
  return rhythmOf(around, (later[0]?.amountCents ?? 0) > 0) !== null;
};

type Sharing = [name: string, rows: Transaction[]][];

const carriesOn = (earlier: Transaction[], later: Transaction[]): boolean => {
  const [last, first] = [earlier.at(-1) as Transaction, later[0] as Transaction];
  return (
    last.accountId === first.accountId &&
    within(first.amountCents, last.amountCents, SAME_AMOUNT_PERCENT)
  );
};

const onePayee = (inTurn: Sharing): boolean => {
  const noOverlap = inTurn.every(([, a], i) =>
    inTurn.slice(i + 1).every(([, b]) => tookOver(a, b)),
  );
  return (
    noOverlap &&
    inTurn.every(([, later], i) => {
      const earlier = inTurn[i - 1]?.[1];
      if (!earlier) return true;
      const categories = new Set([...earlier, ...later].flatMap((t) => t.categoryId ?? []));
      return categories.size <= 1 || carriesOn(earlier, later);
    })
  );
};

export const ownBankTexts = (rows: Transaction[]): Map<string, Sharing> => {
  const texts = new Map<string, Map<string, Transaction[]>>();
  for (const t of rows) {
    const payee = normalizePayee(sourceMerchantOf(t));
    const text = bankText(t);
    if (!payee || !text) continue;
    const way = t.amountCents > 0 ? "in" : "out";
    const names = texts.get(`${way}|${text}`) ?? new Map<string, Transaction[]>();
    texts.set(`${way}|${text}`, names);
    const own = names.get(`${way}|${payee}`);
    if (own) own.push(t);
    else names.set(`${way}|${payee}`, [t]);
  }
  const owned = new Map<string, Sharing>();
  for (const [text, names] of texts) {
    const inTurn: Sharing = [...names].sort(([, a], [, b]) =>
      (a[0]?.date ?? "").localeCompare(b[0]?.date ?? ""),
    );
    if (onePayee(inTurn)) owned.set(text, inTurn);
  }
  return owned;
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
  }
  const paidAs = new Map<string, Transaction[]>();
  for (const [key, t] of named) {
    const own = paidAs.get(key);
    if (own) own.push(t);
    else paidAs.set(key, [t]);
  }
  for (const sharing of ownBankTexts(named.map(([, t]) => t)).values()) {
    for (const [i, [key, later]] of sharing.entries()) {
      const [before, earlier] = sharing[i - 1] ?? [];
      if (before && earlier && oneRhythm(earlier, later)) join(before, key);
    }
  }
  const names = [...new Set(named.map(([key]) => key))].sort();
  const usual = (name: string) => median((paidAs.get(name) ?? []).map((t) => t.amountCents));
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
  const size = (rows: Transaction[]) => median(rows.map((t) => t.amountCents));
  const day = (t: Transaction) => Number(t.date.slice(8));
  const apart = Math.abs(day(last) - day(first));
  const samePlace =
    last.categoryId !== null &&
    last.categoryId === first.categoryId &&
    last.accountId === first.accountId &&
    Math.sign(last.amountCents) === Math.sign(first.amountCents) &&
    Math.min(apart, 31 - apart) <= RENAME_DAY_SPREAD;
  if (!samePlace) return false;
  const gap = daysApart(last.date, first.date);
  return gap > 0 && gap <= RENAME_GAP_DAYS && within(size(next), size(old), RENAME_PERCENT);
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
