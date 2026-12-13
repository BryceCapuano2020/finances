import { daysBetween } from "../dates.ts";
import type { IsoDate, RecurringStream } from "../domain.ts";
import { nextOccurrence } from "./cadence.ts";

const GRACE_DAYS = 3;

const missedTwoCycles = (stream: RecurringStream, today: IsoDate): boolean => {
  if (!stream.lastDate) return false;
  const second = nextOccurrence(nextOccurrence(stream.lastDate, stream.cadence), stream.cadence);
  return daysBetween(second, today) > GRACE_DAYS;
};

export const liveStreams = (streams: RecurringStream[], today: IsoDate): RecurringStream[] =>
  streams.filter((stream) => !missedTwoCycles(stream, today));
