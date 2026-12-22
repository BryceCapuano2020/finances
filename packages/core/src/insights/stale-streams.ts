import { duesIn, type EntryDue } from "../budget/dues.ts";
import { addDays, daysBetween } from "../dates.ts";
import type { Detector, IsoDate, Snapshot } from "../domain.ts";
import { dueDates, type ScheduleEntry } from "../schedule/index.ts";

const LOOK_BACK_DAYS = 400;
const AHEAD_DAYS = 400;
const MISSED = 2;

const lastPaid = (snapshot: Snapshot, dues: EntryDue[]): IsoDate | undefined => {
  const ids = new Set(dues.flatMap((d) => d.payments.map((p) => p.transactionId)));
  return snapshot.transactions
    .filter((t) => ids.has(t.id))
    .map((t) => t.date)
    .sort()
    .at(-1);
};

const nextAfter = (entry: ScheduleEntry, day: IsoDate): IsoDate | undefined =>
  dueDates(entry, addDays(day, 1), addDays(day, AHEAD_DAYS))[0];

export const staleStreams: Detector = (snapshot) => {
  const { asOf } = snapshot;
  const bills = new Map<string, EntryDue[]>();
  for (const due of duesIn(snapshot, addDays(asOf, -LOOK_BACK_DAYS), asOf, asOf))
    if (due.kind !== "paycheck") bills.set(due.entryId, [...(bills.get(due.entryId) ?? []), due]);
  return [...bills.values()].flatMap((dues) => {
    const { entry } = dues[0] as EntryDue;
    const lastDate = lastPaid(snapshot, dues);
    const nextDate = nextAfter(entry, asOf);
    if (!lastDate || !nextDate || dues.filter((d) => d.status === "late").length < MISSED)
      return [];
    const days = daysBetween(lastDate, asOf);
    return [
      {
        key: `data_hygiene:stale_stream:${entry.id}`,
        kind: "data_hygiene",
        severity: "warn",
        label: entry.name,
        title: `${entry.name} last paid ${days} days ago`,
        detail: `The stream still forecasts a charge on ${nextDate}. It may have stopped.`,
        figures: [
          { label: "Last paid", value: lastDate },
          { label: "Next due", value: nextDate },
          { label: "Amount", cents: Math.abs(entry.amountCents) },
        ],
        subjectIds: [entry.id],
      },
    ];
  });
};
