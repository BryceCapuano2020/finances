import { daysBetween } from "../dates.ts";
import type { Cadence, Detector } from "../domain.ts";

const PERIOD_DAYS: Record<Cadence, number> = {
  weekly: 7,
  biweekly: 14,
  semimonthly: 15,
  monthly: 30,
  quarterly: 91,
  annual: 365,
};

const STALE_PERIODS = 2;

export const staleStreams: Detector = (snapshot) =>
  snapshot.recurring.flatMap((stream) => {
    const { lastDate, nextDate } = stream;
    if (!lastDate || !nextDate || nextDate <= snapshot.asOf) return [];
    const days = daysBetween(lastDate, snapshot.asOf);
    if (days <= STALE_PERIODS * PERIOD_DAYS[stream.cadence]) return [];
    return [
      {
        key: `data_hygiene:stale_stream:${stream.id}`,
        kind: "data_hygiene",
        severity: "warn",
        label: stream.merchant,
        title: `${stream.merchant} last paid ${days} days ago`,
        detail: `The stream still forecasts a charge on ${nextDate}. It may have stopped.`,
        figures: [
          { label: "Last paid", value: lastDate },
          { label: "Next due", value: nextDate },
          { label: "Amount", cents: Math.abs(stream.amountCents) },
        ],
        subjectIds: [stream.id],
      },
    ];
  });
