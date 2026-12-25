import { addDays, addMonths, daysBetween, monthEnd, monthOf } from "../dates.ts";
import type { Category, IsoDate, Transaction } from "../domain.ts";
import { cycleDays } from "./cadence.ts";
import { isCarried } from "./carried.ts";
import { isCashWithdrawal } from "./classify.ts";
import { type Context, detect, type Found, groupSeries } from "./detect.ts";
import { offeredPayees } from "./edits.ts";
import { homeSeries, ONE_AT_A_TIME } from "./home.ts";
import { ownedMatcher } from "./owned.ts";
import { knownPayees, normalizePayee } from "./payee.ts";
import type { ScheduleEntry } from "./types.ts";

const HISTORY_MONTHS = 13;

const historyStart = (today: IsoDate): IsoDate => {
  const month = addMonths(monthOf(today), -HISTORY_MONTHS);
  const day = `${month}-${today.slice(8)}`;
  return day > monthEnd(month) ? addDays(monthEnd(month), 1) : day;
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
  seen = transactions,
  paired: ReadonlySet<string> = new Set(),
): Found[] => {
  const booked = transactions.filter(
    (t) =>
      !t.pending &&
      !paired.has(t.id) &&
      t.countAsSpending !== false &&
      t.amountCents !== 0 &&
      t.date <= today,
  );
  const newest = booked.reduce((last, t) => (t.date > last ? t.date : last), "");
  const start = historyStart(newest || today);
  const rows = booked
    .filter((t) => t.date >= start)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const owned = entries.filter((e) => e.state !== "suggested" || isCarried(e));
  const billCategories = new Set(
    owned.filter((e) => e.state === "confirmed").flatMap((e) => e.categoryId ?? []),
  );
  const context = {
    today,
    billCategories,
    storedPayees: new Set(owned.flatMap((e) => [...knownPayees(e.payees)])),
    categories: new Map(categories.map((c) => [c.id, c])),
  };
  const charged = rows.filter((t) => !isCashWithdrawal(t, context.categories));
  const { homes, rest } = homeSeries(charged, context.categories);
  const found = takenOver(
    [...homes, ...groupSeries(rest)].flatMap((series) => detect(series, context)),
    context,
  );
  const listed = ownedMatcher(owned, rows, today);
  const offered = knownPayees(offeredPayees(entries, seen, today, categories, paired));
  const unlisted = found.filter(
    ({ entry }) => !listed(entry) && [...knownPayees(entry.payees)].every((p) => !offered.has(p)),
  );
  return withIds(unlisted, new Set(owned.map((e) => e.id)));
};

/** Entries the owner does not have yet. Ones still `suggested` are found again, to be refreshed. */
export const suggest = (
  transactions: Transaction[],
  entries: ScheduleEntry[],
  today: IsoDate,
  categories: Category[] = [],
  seen = transactions,
  paired: ReadonlySet<string> = new Set(),
): ScheduleEntry[] =>
  suggestions(transactions, entries, today, categories, seen, paired).map((found) => found.entry);
