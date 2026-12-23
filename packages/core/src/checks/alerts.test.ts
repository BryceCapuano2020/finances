import { describe, expect, it } from "vitest";
import { alertChanges, checkAlerts, isDailyCheckRun, syncAlerts } from "./alerts.ts";

const now = new Date("2030-03-10T12:00:00Z");
const item = {
  id: "i1",
  error: null,
  lastSyncedAt: "2030-03-10T06:00:00Z",
  createdAt: "2030-01-01T00:00:00Z",
};
const counts = (found: { kind: string; count: number }[]) =>
  Object.fromEntries([...found].sort((x, y) => x.count - y.count).map((a) => [a.kind, a.count]));
const sync = (
  over = {},
  runs: { source: string; ok: boolean; finishedAt?: string }[] = [],
  threw = false,
) =>
  counts(
    syncAlerts({
      now,
      items: [{ ...item, ...over }],
      runs: runs.map((r) => ({ finishedAt: now.toISOString(), ...r })),
      threw,
    }),
  );

describe("daily slot", () => {
  it.each([
    ["2030-12-15T12:00:00Z", true],
    ["2030-12-15T18:00:00Z", false],
    ["2030-07-15T12:00:00Z", true],
    ["2030-07-15T06:00:00Z", false],
  ])("is once a day: %s", (at, expected) => {
    expect(isDailyCheckRun(new Date(at), "America/Los_Angeles")).toBe(expected);
  });
});

describe("sync alerts", () => {
  it("is quiet for a bank that synced today", () => {
    expect(sync()).toEqual({ item_error: 0, sync_stale: 0, sync_failed: 0 });
  });

  it.each([
    ["item_error", { error: "ITEM_LOGIN_REQUIRED" }],
    ["sync_stale", { lastSyncedAt: "2030-03-09T11:00:00Z" }],
    ["sync_stale", { lastSyncedAt: null }],
  ])("raises %s", (kind, over) => {
    expect(sync(over)[kind]).toBe(1);
  });

  it("waits a day for a bank that was just linked", () => {
    expect(sync({ lastSyncedAt: null, createdAt: "2030-03-10T00:00:00Z" }).sync_stale).toBe(0);
  });

  it("raises a failed source and a sync that threw", () => {
    expect(sync({}, [{ source: "plaid", ok: false }]).sync_failed).toBe(1);
    expect(sync({}, [], true).sync_failed).toBe(1);
  });
});

describe("one alert per cause", () => {
  const failed = [{ source: "plaid", ok: false }];

  it("names a broken bank once", () => {
    const found = sync({ error: "ITEM_LOGIN_REQUIRED", lastSyncedAt: null }, failed);
    expect(found).toEqual({ item_error: 1, sync_failed: 0 });
    expect(found).not.toHaveProperty("sync_stale");
  });

  it("ignores the old failure of a source that no longer runs", () => {
    const old = [{ source: "monarch", ok: false, finishedAt: "2029-01-01T00:00:00Z" }];
    expect(sync({}, old).sync_failed).toBe(0);
  });
});

describe("check alerts", () => {
  it.each([
    ["differs", [1]],
    ["ties", [0]],
    ["unsettled", []],
    ["stale", []],
    ["skipped", []],
  ] as const)("reads a %s tie-out", (outcome, expected) => {
    const found = checkAlerts([{ accountId: "a", tieOut: outcome, sure: 0 }]);
    expect(found.filter((a) => a.kind === "tie_out").map((a) => a.count)).toEqual(expected);
  });

  it("raises what is new and clears what is confirmed gone", () => {
    const alert = (subject: string, count: number) => ({
      kind: "tie_out" as const,
      subject,
      count,
    });
    const found = [alert("open", 1), alert("new", 1), alert("fixed", 0), alert("fine", 0)];
    expect(alertChanges([alert("open", 1), alert("fixed", 1), alert("held", 1)], found)).toEqual({
      raise: [alert("new", 1)],
      clear: [alert("fixed", 0)],
    });
  });
});
