import { monthEnd, monthOf } from "../dates.ts";
import type { Category, IsoDate, IsoMonth, RecurringStream, Snapshot } from "../domain.ts";
import { cadenceOf, type DetectedCadence, nextOccurrence } from "../recurring/cadence.ts";
import { liveStreams } from "../recurring/live.ts";
import { monthlyBill } from "./monthly-bills.ts";
import { expenseTransactions } from "./spend.ts";
import { median } from "./stats.ts";

export const idsOf = (snapshot: Snapshot, ...kinds: Array<Category["variability"]>): Set<string> =>
  new Set(snapshot.categories.filter((c) => kinds.includes(c.variability)).map((c) => c.id));

const fixedIds = (snapshot: Snapshot): Set<string> => idsOf(snapshot, "fixed");

export const billIds = (snapshot: Snapshot): Set<string> => {
  const streamed = new Set(snapshot.recurring.map((s) => s.categoryId ?? ""));
  return new Set(
    snapshot.categories
      .filter(
        (c) => c.variability === "fixed" || (c.variability === "non_monthly" && streamed.has(c.id)),
      )
      .map((c) => c.id),
  );
};

const HISTORY_CHARGES = 6;
const MIN_CHARGES = 3;

const inferredStreams = (snapshot: Snapshot, today: IsoDate): RecurringStream[] => {
  const streamed = new Set(
    [
      ...liveStreams(snapshot.recurring, today),
      ...snapshot.recurring.filter((s) => s.rejected),
    ].map((s) => s.categoryId ?? ""),
  );
  const charges = expenseTransactions(snapshot).filter((t) => t.amountCents < 0 && t.date <= today);
  return [...fixedIds(snapshot)]
    .filter((id) => !streamed.has(id))
    .flatMap((id) => {
      const own = charges
        .filter((t) => t.categoryId === id)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-HISTORY_CHARGES);
      const last = own.at(-1);
      const cadence: DetectedCadence | null =
        own.length >= MIN_CHARGES ? cadenceOf(own.map((t) => t.date)) : null;
      if (cadence !== "weekly" && cadence !== "biweekly") {
        const monthly = monthlyBill(
          charges.filter((t) => t.categoryId === id),
          today,
        );
        if (monthly)
          return [
            {
              id: `inferred-${id}`,
              merchant: monthly.merchant,
              cadence: "monthly" as const,
              amountCents: -monthly.amountCents,
              accountId: monthly.accountId,
              categoryId: id,
              lastDate: monthly.lastDate,
              nextDate: monthly.nextDate,
            },
          ];
      }
      if (!last || !cadence) return [];
      return [
        {
          id: `inferred-${id}`,
          merchant: last.merchant,
          cadence,
          amountCents: median(own.map((t) => t.amountCents)),
          accountId: last.accountId,
          categoryId: id,
          lastDate: last.date,
          nextDate: nextOccurrence(last.date, cadence),
        },
      ];
    });
};

export const billStreams = (snapshot: Snapshot, today: IsoDate): RecurringStream[] =>
  liveStreams([...snapshot.recurring, ...inferredStreams(snapshot, today)], today);

export const dueIn = (stream: RecurringStream, month: IsoMonth): IsoDate | null => {
  const anchor = stream.nextDate ?? stream.lastDate;
  if (!anchor) return null;
  const inMonth = [stream.nextDate, stream.lastDate].find((d) => d && monthOf(d) === month);
  const monthly = stream.cadence === "monthly";
  const day = Math.min(Number(anchor.slice(8, 10)), Number(monthEnd(month).slice(8, 10)));
  return inMonth ?? (monthly ? `${month}-${String(day).padStart(2, "0")}` : null);
};

export interface BillDue {
  date: IsoDate;
  streamCents: number;
  merchants: string[];
  /** Set when a stream due in the month is not monthly. */
  otherCadence?: true;
}

export const billDues = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<string, BillDue> => {
  const ids = billIds(snapshot);
  const dues = new Map<string, BillDue>();
  for (const stream of billStreams(snapshot, today)) {
    const id = stream.categoryId ?? "";
    if (!ids.has(id)) continue;
    const date = dueIn(stream, month);
    if (!date) continue;
    const known = dues.get(id);
    dues.set(id, {
      date: known && known.date < date ? known.date : date,
      streamCents: (known?.streamCents ?? 0) + Math.abs(stream.amountCents),
      merchants: [...(known?.merchants ?? []), stream.merchant.toLowerCase()],
      ...(known?.otherCadence || stream.cadence !== "monthly" ? { otherCadence: true } : {}),
    });
  }
  return dues;
};

export const billDueDates = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<string, IsoDate> =>
  new Map([...billDues(snapshot, month, today)].map(([id, due]) => [id, due.date]));
