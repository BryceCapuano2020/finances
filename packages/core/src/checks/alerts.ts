import type { TieOutOutcome } from "./tie-out.ts";

const DAY_MS = 86_400_000;
const SLOT_HOURS = 6;

export type AlertKind = "item_error" | "sync_stale" | "sync_failed" | "tie_out" | "duplicates";

export interface Alert {
  kind: AlertKind;
  subject: string;
  count: number;
}

export const isDailyCheckRun = (at: Date, timeZone = "UTC") =>
  Number(
    new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(at),
  ) < SLOT_HOURS;

export interface SyncHealth {
  now: Date;
  items: { id: string; error: string | null; lastSyncedAt: string | null; createdAt: string }[];
  runs: { source: string; ok: boolean; finishedAt: string }[];
  threw: boolean;
}

export const syncAlerts = ({ now, items, runs, threw }: SyncHealth): Alert[] => {
  const alert = (kind: AlertKind, subject: string, on: boolean) => ({
    kind,
    subject,
    count: on ? 1 : 0,
  });
  const old = (since: string) => now.getTime() - Date.parse(since) > DAY_MS;
  const broken = items.some((i) => i.error !== null);
  return [
    ...items.flatMap((i) => [
      alert("item_error", i.id, i.error !== null),
      ...(i.error === null ? [alert("sync_stale", i.id, old(i.lastSyncedAt ?? i.createdAt))] : []),
    ]),
    ...runs
      .filter((r) => !old(r.finishedAt) && !(broken && r.source === "plaid"))
      .map((r) => alert("sync_failed", r.source, !r.ok)),
    alert("sync_failed", "job", threw),
  ];
};

export const checkAlerts = (
  accounts: { accountId: string; tieOut: TieOutOutcome; sure: number }[],
): Alert[] =>
  accounts.flatMap(({ accountId: subject, tieOut, sure }): Alert[] => [
    ...(tieOut === "differs" || tieOut === "ties"
      ? [{ kind: "tie_out" as const, subject, count: tieOut === "differs" ? 1 : 0 }]
      : []),
    { kind: "duplicates", subject, count: sure },
  ]);

export const alertChanges = (open: Pick<Alert, "kind" | "subject">[], found: Alert[]) => {
  const isOpen = (a: Alert) => open.some((o) => o.kind === a.kind && o.subject === a.subject);
  return {
    raise: found.filter((a) => a.count > 0 && !isOpen(a)),
    clear: found.filter((a) => a.count === 0 && isOpen(a)),
  };
};
