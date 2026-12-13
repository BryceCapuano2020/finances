import { describe, expect, it } from "vitest";
import { pillView, syncAge, syncPill } from "./syncPill.ts";

const now = Date.parse("2030-12-10T12:00:00Z");

describe("syncPill", () => {
  it("shows short ages and stays calm when fresh", () => {
    expect(syncPill("2030-12-10T11:47:00Z", now)).toEqual({ label: "13m", stale: false });
    expect(syncPill("2030-12-10T11:59:50Z", now)).toEqual({ label: "now", stale: false });
    expect(syncPill("2030-12-10T09:00:00Z", now)).toEqual({ label: "3h", stale: false });
  });
  it("turns amber when stale", () => {
    expect(syncPill("2030-12-09T09:00:00Z", now)).toEqual({ label: "1d", stale: true });
    expect(syncPill(null, now)).toEqual({ label: "never", stale: true });
  });
});

describe("pillView", () => {
  const ok = (finishedAt: string) => ({
    source: "plaid" as const,
    startedAt: finishedAt,
    finishedAt,
    ok: true,
    counts: {},
  });
  const item = (error: string | null) => ({
    itemId: "i",
    institutionName: "Bank",
    error,
    createdAt: "2030-01-01T00:00:00Z",
  });

  it("reads healthy syncs as an age", () => {
    const view = pillView({ plaid: ok("2030-12-10T11:47:00Z") }, [item(null)], now);
    expect(view).toEqual({ text: "13m", aria: "Last sync 13m", alert: false });
  });
  it("flags a bank that needs a reconnect", () => {
    const view = pillView(
      { plaid: ok("2030-12-10T11:47:00Z") },
      [item("ITEM_LOGIN_REQUIRED")],
      now,
    );
    expect(view).toEqual({
      text: "13m",
      aria: "Last sync 13m, reconnect needed",
      alert: true,
    });
  });
  it("flags a failed sync without an age", () => {
    const failed = { ...ok("2030-12-10T11:47:00Z"), ok: false };
    expect(pillView({ plaid: failed }, [], now)).toEqual({
      text: "failed",
      aria: "Last sync failed",
      alert: true,
    });
  });
  it("turns stale when plaid is old even if another source is fresh", () => {
    const view = pillView(
      {
        plaid: ok("2029-11-01T00:00:00Z"),
        monarch: { ...ok("2030-12-10T11:59:50Z"), source: "monarch" },
      },
      [],
      now,
    );
    expect(view).toEqual({ text: "now", aria: "Last sync now", alert: true });
  });
  it("says never when nothing synced", () => {
    expect(pillView({}, [], now)).toEqual({ text: "never", aria: "Never synced", alert: true });
  });
});

describe("syncAge", () => {
  it("matches the pill label", () => {
    expect(syncAge("2030-12-10T10:30:00Z", now)).toBe("1h");
  });
});
