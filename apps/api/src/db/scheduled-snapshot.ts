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
  const [snapshot, entries] = await Promise.all([
    store.snapshot(from, to),
    store.scheduleEntries(),
  ]);
  return { ...snapshot, schedule: snapshot.schedule ?? entries };
};
