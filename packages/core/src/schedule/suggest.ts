import { addDays, addMonths, daysBetween, monthEnd, monthOf } from "../dates.ts";
import type { Category, IsoDate, Transaction } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { cycleDays } from "./cadence.ts";
import { isCarried } from "./carried.ts";
import {
  type Context,
  detect,
  type Found,
  groupSeries,
  homeSeries,
  ONE_AT_A_TIME,
} from "./detect.ts";
import { renameFinder } from "./edits.ts";
import { normalizePayee, payeeMatches } from "./payee.ts";
import { isNewPrice } from "./replaced.ts";
import type { ScheduleEntry } from "./types.ts";

const HISTORY_MONTHS = 13;

const historyStart = (today: IsoDate): IsoDate => {
  const month = addMonths(monthOf(today), -HISTORY_MONTHS);
  const day = `${month}-${today.slice(8)}`;
  return day > monthEnd(month) ? addDays(monthEnd(month), 1) : day;
};

const alreadyListed = (
  found: ScheduleEntry,
  entry: ScheduleEntry,
  rows: Transaction[],
  renamedTo: (entry: ScheduleEntry) => Transaction | undefined,
): boolean => {
  const own = rows.filter((t) => payeeMatches(found.payees, t));
  const renamed = renamedTo(entry);
  if (renamed && own.includes(renamed)) return true;
  const sameAmount =
    found.amountVaries ||
    entry.amountVaries ||
    within(found.amountCents, entry.amountCents, SETTLES_PERCENT);
  return (
    Math.sign(found.amountCents) === Math.sign(entry.amountCents) &&
    sameAmount &&
    own.some((t) => payeeMatches(entry.payees, t))
  );
};

const TAKEOVER_DAYS = 5;

const takenOver = (found: Found[], { today, categories }: Context): Found[] =>
  found.filter(
    (old) =>
      !found.some(
        (next) =>
          next !== old &&
          ONE_AT_A_TIME.test(categories.get(old.entry.categoryId ?? "")?.name ?? "") &&
          next.entry.categoryId === old.entry.categoryId &&
          next.entry.amountCents < 0 &&
          old.entry.amountCents < 0 &&
          next.since >= addDays(old.until, -TAKEOVER_DAYS) &&
          daysBetween(old.until, today) > cycleDays(old.entry.cadence) * 1.5,
      ),
  );

const idOf = (entry: ScheduleEntry): string =>
  `suggested:${entry.kind}:${normalizePayee(entry.payees[0] ?? entry.name)}`;

// A payer's second entry adds its amount, so one never overwrites the other.
const withIds = (found: Found[], taken: Set<string>): Found[] =>
  found.map((one) => {
    const { entry } = one;
    const id = taken.has(idOf(entry)) ? `${idOf(entry)}:${entry.amountCents}` : idOf(entry);
    taken.add(id);
    return { ...one, entry: { ...entry, id } };
  });

export const suggestions = (
  transactions: Transaction[],
  entries: ScheduleEntry[],
  today: IsoDate,
  categories: Category[] = [],
): Found[] => {
  const start = historyStart(today);
  const rows = transactions
    .filter((t) => !t.pending && t.countAsSpending !== false && t.amountCents !== 0)
    .filter((t) => t.date >= start && t.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const owned = entries.filter((e) => e.state !== "suggested" || isCarried(e));
  const billCategories = new Set(
    owned.filter((e) => e.state === "confirmed").flatMap((e) => e.categoryId ?? []),
  );
  const renames = renameFinder(rows, today, owned);
  const known = new Map<ScheduleEntry, Transaction | undefined>();
  const renamedTo = (entry: ScheduleEntry) => {
    if (!known.has(entry)) known.set(entry, renames(entry));
    return known.get(entry);
  };
  const context = {
    today,
    billCategories,
    categories: new Map(categories.map((c) => [c.id, c])),
  };
  const { homes, rest } = homeSeries(rows, context.categories);
  const found = takenOver(
    [...homes, ...groupSeries(rest)].flatMap((series) => detect(series, context)),
    context,
  ).filter(
    ({ entry: f }) =>
      !owned.some(
        (entry) => alreadyListed(f, entry, rows, renamedTo) || isNewPrice(f, entry, owned, rows),
      ),
  );
  return withIds(found, new Set(owned.map((e) => e.id)));
};

/** Entries the owner does not have yet. Ones still `suggested` are found again, to be refreshed. */
export const suggest = (
  transactions: Transaction[],
  entries: ScheduleEntry[],
  today: IsoDate,
  categories: Category[] = [],
): ScheduleEntry[] =>
  suggestions(transactions, entries, today, categories).map((found) => found.entry);
