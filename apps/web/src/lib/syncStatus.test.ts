import type { SyncResult } from "@finances/core";
import { describe, expect, it } from "vitest";
import { latestSyncFailed } from "./syncStatus.ts";

const r = (source: SyncResult["source"], finishedAt: string): SyncResult => ({
  source,
  startedAt: finishedAt,
  finishedAt,
  ok: true,
  counts: { transactions: 1 },
});

describe("latestSyncFailed", () => {
  const failed = (source: SyncResult["source"], finishedAt: string): SyncResult => ({
    ...r(source, finishedAt),
    ok: false,
  });
  it("is true when the newest sync failed", () => {
    expect(
      latestSyncFailed({
        monarch: r("monarch", "2030-12-10T07:00:00Z"),
        plaid: failed("plaid", "2030-12-10T08:00:00Z"),
      }),
    ).toBe(true);
  });
  it("ignores a failed Monarch import", () => {
    expect(latestSyncFailed({ monarch: failed("monarch", "2030-12-10T09:00:00Z") })).toBe(false);
  });
  it("is false when nothing synced", () => {
    expect(latestSyncFailed({ monarch: null })).toBe(false);
  });
});
