import type { IsoDate, ScheduleEntry, Snapshot } from "@finances/core";

export interface ScheduledReads {
  snapshot(from: IsoDate, to: IsoDate, schedule?: ScheduleEntry[]): Promise<Snapshot>;
  scheduleEntries(): Promise<ScheduleEntry[]>;
}

export const scheduledSnapshot = async (
  store: ScheduledReads,
  from: IsoDate,
  to: IsoDate,
): Promise<Snapshot> => {
  const entries = await store.scheduleEntries();
  const snapshot = await store.snapshot(from, to, entries);
  return { ...snapshot, schedule: snapshot.schedule ?? entries };
};
