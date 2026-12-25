import type { IsoDate, ScheduleEntry, Snapshot } from "@finances/core";

export interface ScheduledReads {
  snapshot(from: IsoDate, to: IsoDate, schedule?: Promise<ScheduleEntry[]>): Promise<Snapshot>;
  scheduleEntries(): Promise<ScheduleEntry[]>;
}

export const scheduledSnapshot = async (
  store: ScheduledReads,
  from: IsoDate,
  to: IsoDate,
): Promise<Snapshot> => {
  const entries = store.scheduleEntries();
  const [snapshot, found] = await Promise.all([store.snapshot(from, to, entries), entries]);
  return { ...snapshot, schedule: snapshot.schedule ?? found };
};
