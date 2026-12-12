const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const STALE_HOURS = 12;

export const syncPill = (
  finishedAt: string | null,
  nowMs: number,
): { label: string; stale: boolean } => {
  if (!finishedAt) return { label: "never", stale: true };
  const age = Math.max(0, nowMs - Date.parse(finishedAt));
  const stale = age > STALE_HOURS * HOUR;
  if (age < MINUTE) return { label: "now", stale };
  if (age < HOUR) return { label: `${Math.floor(age / MINUTE)}m`, stale };
  if (age < 24 * HOUR) return { label: `${Math.floor(age / HOUR)}h`, stale };
  return { label: `${Math.floor(age / (24 * HOUR))}d`, stale };
};
