import type { RecurringStream } from "../domain.ts";

const AMOUNT_TOLERANCE_PERCENT = 10;

const normalized = (text: string): string => text.trim().replace(/\s+/g, " ").toLowerCase();

const isDetected = (stream: RecurringStream): boolean => stream.source === "detected";

const sameStream = (a: RecurringStream, b: RecurringStream): boolean => {
  const larger = Math.max(Math.abs(a.amountCents), Math.abs(b.amountCents));
  return (
    isDetected(a) !== isDetected(b) &&
    normalized(a.merchant) === normalized(b.merchant) &&
    a.cadence === b.cadence &&
    (a.accountId === null || b.accountId === null || a.accountId === b.accountId) &&
    Math.abs(a.amountCents - b.amountCents) * 100 <= larger * AMOUNT_TOLERANCE_PERCENT
  );
};

export const mergeStreams = (streams: RecurringStream[]): RecurringStream[] => {
  const kept: RecurringStream[] = [];
  for (const stream of [...streams].sort((a, b) => +isDetected(a) - +isDetected(b))) {
    const twin = kept.findIndex((k) => sameStream(k, stream));
    const first = kept[twin];
    if (!first) kept.push(stream);
    else if (stream.rejected && !first.rejected) kept[twin] = { ...first, rejected: true };
  }
  return streams.flatMap((s) => kept.find((k) => k.id === s.id) ?? []);
};
