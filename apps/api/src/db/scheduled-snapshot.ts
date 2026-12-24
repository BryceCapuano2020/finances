import type { IsoDate, ScheduleEntry, Snapshot } from "@finances/core";

export interface ScheduledReads {
  snapshot(from: IsoDate, to: IsoDate): Promise<Snapshot>;
  scheduleEntries(): Promise<ScheduleEntry[]>;
}

export const scheduledSnapshot = async (
  store: ScheduledReads,
  from: IsoDate,
  to: IsoDate,
): Promise<Snapshot> => {
  const snapshot = await store.snapshot(from, to);
  return snapshot.schedule ? snapshot : { ...snapshot, schedule: await store.scheduleEntries() };
};
