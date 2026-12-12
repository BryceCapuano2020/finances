import type { SyncResult } from "@finances/core";
import { describe, expect, it } from "vitest";
import { latestSyncAt, latestSyncFailed } from "./syncStatus.ts";

const r = (source: SyncResult["source"], finishedAt: string): SyncResult => ({
  source,
  startedAt: finishedAt,
  finishedAt,
  ok: true,
  counts: { transactions: 1 },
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

describe("latestSyncFailed", () => {
  const failed = (source: SyncResult["source"], finishedAt: string): SyncResult => ({
    ...r(source, finishedAt),
    ok: false,
  });
  it("is true when the newest sync failed", () => {
    expect(
      latestSyncFailed({
        monarch: r("monarch", "2030-12-10T07:00:00Z"),
        snaptrade: failed("snaptrade", "2030-12-10T08:00:00Z"),
      }),
    ).toBe(true);
  });
  it("is false when a later sync succeeded", () => {
    expect(
      latestSyncFailed({
        monarch: failed("monarch", "2030-12-10T07:00:00Z"),
        snaptrade: r("snaptrade", "2030-12-10T08:00:00Z"),
      }),
    ).toBe(false);
  });
  it("is false when nothing synced", () => {
    expect(latestSyncFailed({ monarch: null })).toBe(false);
  });
});

describe("latestSyncAt ignores syncs that wrote nothing", () => {
  const withCounts = (
    source: SyncResult["source"],
    finishedAt: string,
    counts: Record<string, number>,
  ): SyncResult => ({ ...r(source, finishedAt), counts });
  it("uses the newest sync that wrote rows", () => {
    expect(
      latestSyncAt({
        monarch: withCounts("monarch", "2030-12-10T07:00:00Z", { transactions: 3 }),
        snaptrade: withCounts("snaptrade", "2030-12-10T08:00:00Z", { accounts: 0, holdings: 0 }),
      }),
    ).toBe("2030-12-10T07:00:00Z");
  });
  it("is null when every sync wrote nothing", () => {
    expect(
      latestSyncAt({ monarch: withCounts("monarch", "2030-12-10T07:00:00Z", { accounts: 0 }) }),
    ).toBeNull();
  });
});
