import type { SyncResult } from "@finances/core";
import { describe, expect, it } from "vitest";
import { latestSyncAt } from "./syncStatus.ts";

const r = (source: SyncResult["source"], finishedAt: string): SyncResult => ({
  source,
  startedAt: finishedAt,
  finishedAt,
  ok: true,
  counts: {},
});

describe("latestSyncAt", () => {
  it("picks the newest finish across sources", () => {
    expect(
      latestSyncAt({
        monarch: r("monarch", "2030-12-10T07:00:00Z"),
        snaptrade: r("snaptrade", "2030-12-10T08:00:00Z"),
      }),
    ).toBe("2030-12-10T08:00:00Z");
  });
  it("skips sources that never synced", () => {
    expect(latestSyncAt({ monarch: null, snaptrade: r("snaptrade", "2030-12-10T08:00:00Z") })).toBe(
      "2030-12-10T08:00:00Z",
    );
  });
  it("is null when nothing synced", () => {
    expect(latestSyncAt({ monarch: null, snaptrade: null })).toBeNull();
  });
});

describe("latestSyncAt with a plaid key", () => {
  it("ignores sources the API does not list", () => {
    expect(latestSyncAt({ plaid: r("plaid", "2030-12-10T09:00:00Z") })).toBe(
      "2030-12-10T09:00:00Z",
    );
  });
});
