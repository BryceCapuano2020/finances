import { daysBetween } from "../dates.ts";
import type { IsoDate, RecurringStream, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { nextOccurrence } from "./cadence.ts";

const GRACE_DAYS = 3;

const missedTwoCycles = (stream: RecurringStream, today: IsoDate): boolean => {
  if (!stream.lastDate) return false;
  const second = nextOccurrence(nextOccurrence(stream.lastDate, stream.cadence), stream.cadence);
  return daysBetween(second, today) > GRACE_DAYS;
};

export const liveStreams = (streams: RecurringStream[], today: IsoDate): RecurringStream[] =>
  streams.filter((stream) => !stream.rejected && !missedTwoCycles(stream, today));

const normalized = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

export const streamFor = (
  streams: RecurringStream[],
  tx: Pick<Transaction, "merchant" | "sourceMerchant" | "categoryId">,
): RecurringStream | undefined =>
  streams.find(
    (s) =>
      normalized(s.merchant) === normalized(sourceMerchantOf(tx)) &&
      (s.categoryId === null || s.categoryId === tx.categoryId),
  );
