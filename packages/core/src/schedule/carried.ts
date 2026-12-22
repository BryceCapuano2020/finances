import { addDays, addMonths, daysBetween, monthOf } from "../dates.ts";
import type { Cents, IsoDate, Cadence as StreamCadence, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { median, within } from "./amounts.ts";
import { cycleDays, dueDates } from "./cadence.ts";
import { amountClusters, kindOf, STEADY_PERCENT } from "./detect.ts";
import { fitCadence } from "./fit.ts";
import { normalizePayee } from "./payee.ts";
import type { Cadence, ScheduleEntry } from "./types.ts";

const PREFIX = "moved:";
const RECENT_AMOUNTS = 6;
const STALE_CYCLES = 2;
const GRACE_DAYS = 3;
const FIT_DAYS = 400;
const SHARED_MONTHS = 2;
const SUPPORT_CYCLES = 1.5;
const SUPPORT_PERCENT = 25;

export const isCarried = (entry: Pick<ScheduleEntry, "id">): boolean => entry.id.startsWith(PREFIX);

export interface StreamTerms {
  cadence: StreamCadence;
  amountCents: Cents;
  lastDate: IsoDate | null;
  nextDate: IsoDate | null;
}

export type History = Pick<
  ScheduleEntry,
  | "kind"
  | "name"
  | "payees"
  | "amountCents"
  | "amountVaries"
  | "cadence"
  | "anchor"
  | "endsOn"
  | "categoryId"
  | "accountId"
> & { supported: boolean };

const cadenceOn = (cadence: StreamCadence, date: IsoDate): Cadence => {
  const day = Number(date.slice(8));
  if (cadence === "weekly") return { every: "week", interval: 1 };
  if (cadence === "biweekly") return { every: "week", interval: 2 };
  if (cadence === "semimonthly") return { every: "half-month", days: [1, 15] };
  if (cadence === "quarterly") return { every: "month", interval: 3, day };
  return { every: "month", interval: cadence === "annual" ? 12 : 1, day };
};

const after = (cadence: Cadence, date: IsoDate): IsoDate => {
  const span = { cadence, anchor: date, endsOn: null };
  const until = `${addMonths(monthOf(date), 13)}-28`;
  return dueDates(span, addDays(date, 1), until)[0] ?? date;
};

const payeesOf = (rows: Transaction[], merchant: string): string[] => {
  const named = [merchant, ...rows.flatMap((t) => [sourceMerchantOf(t), t.merchant])];
  const byName = new Map(named.map((name) => [normalizePayee(name), name.trim()]));
  byName.delete("");
  return [...byName.values()];
};

const apart = (a: Transaction[], b: Transaction[]): boolean => {
  const near = (t: Transaction, u: Transaction) =>
    within(t.amountCents, u.amountCents, SUPPORT_PERCENT);
  const shared = a.filter((t) => b.some((u) => monthOf(u.date) === monthOf(t.date) && !near(t, u)));
  return new Set(shared.map((t) => monthOf(t.date))).size >= SHARED_MONTHS;
};

export const billsIn = (rows: Transaction[]): Transaction[][] => {
  if ((rows[0]?.amountCents ?? 0) > 0) return [rows];
  const clusters = amountClusters({ payee: "", rows, days: [] })
    .map((c) => c.rows)
    .filter((c) => c.length > 1);
  const separate = clusters.every((a, i) => clusters.slice(i + 1).every((b) => apart(a, b)));
  return clusters.length > 1 && separate ? clusters : [rows];
};

export const nearAmount = (rows: Transaction[], cents: number): Transaction[] => {
  const near = rows.filter((t) => within(t.amountCents, cents, SUPPORT_PERCENT));
  return near.length ? near : rows;
};

export const isQuiet = (
  entry: Pick<ScheduleEntry, "payees" | "amountCents" | "cadence">,
  rows: Transaction[],
  today: IsoDate,
): boolean => {
  const payees = new Set(entry.payees.map(normalizePayee));
  return !rows.some(
    (t) =>
      daysBetween(t.date, today) <= cycleDays(entry.cadence) * SUPPORT_CYCLES &&
      Math.sign(t.amountCents) === Math.sign(entry.amountCents) &&
      payees.has(normalizePayee(sourceMerchantOf(t))),
  );
};

const scheduled = (
  days: { date: IsoDate; cents: number }[],
  stream: StreamTerms | null,
  income: boolean,
): { cadence: Cadence; anchor: IsoDate; lastPaid: IsoDate | null } | null => {
  const lastPaid = days.at(-1)?.date ?? stream?.lastDate ?? null;
  const dates = days.map((d) => d.date);
  const recent = dates.filter((d) => daysBetween(d, lastPaid ?? d) <= FIT_DAYS);
  const fitted = (some: IsoDate[]) => (some.length > 1 ? fitCadence(some, income) : null);
  const fit = fitted(recent) ?? fitted(dates);
  if (fit) return { cadence: fit.cadence, anchor: fit.next, lastPaid };
  const known = stream?.nextDate ?? lastPaid;
  if (!known) return null;
  const cadence = cadenceOn(stream?.cadence ?? "monthly", known);
  return { cadence, anchor: stream?.nextDate ?? after(cadence, known), lastPaid };
};

export const readHistory = (
  rows: Transaction[],
  merchant: string,
  stream: (StreamTerms & { categoryId: string | null; accountId: string | null }) | null,
  today: IsoDate,
): History | null => {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const income = (sorted[0]?.amountCents ?? stream?.amountCents ?? -1) > 0;
  const byDay = new Map<string, number>();
  for (const t of sorted) byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.amountCents);
  const days = [...byDay].map(([date, cents]) => ({ date, cents }));
  const recent = days.slice(-RECENT_AMOUNTS).map((d) => d.cents);
  const typical = recent.length ? median(recent) : (stream?.amountCents ?? 0);
  const when = scheduled(days, stream, income);
  if (!typical || !when) return null;
  const steady = recent.filter((c) => !within(c, typical, STEADY_PERCENT)).length === 0;
  const latest = sorted.at(-1);
  const cycle = cycleDays(when.cadence);
  const quiet = when.lastPaid ? daysBetween(when.lastPaid, today) : 0;
  const stale = quiet > STALE_CYCLES * cycle + GRACE_DAYS;
  const anchor = stale && when.lastPaid ? when.lastPaid : when.anchor;
  const supported = sorted.some(
    (t) =>
      daysBetween(t.date, today) <= cycle * SUPPORT_CYCLES &&
      within(t.amountCents, stream?.amountCents ?? typical, SUPPORT_PERCENT),
  );
  const code = latest?.providerCategory ?? "";
  return {
    kind: sorted.length > 1 ? kindOf(typical, steady, code) : income ? "paycheck" : "bill",
    name: latest?.merchant ?? merchant,
    payees: payeesOf(sorted, merchant),
    amountCents: typical,
    amountVaries: !steady,
    cadence: when.cadence,
    anchor,
    endsOn: stale ? anchor : null,
    categoryId: latest?.categoryId ?? stream?.categoryId ?? null,
    accountId: latest?.accountId ?? stream?.accountId ?? null,
    supported,
  };
};
