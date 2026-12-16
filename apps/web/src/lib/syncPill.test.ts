import type { Account } from "@finances/core";
import { describe, expect, it } from "vitest";
import type { PlaidItem } from "./plaid.ts";
import { pillView, syncAge, syncPill } from "./syncPill.ts";

const now = Date.parse("2030-12-10T12:00:00Z");

describe("syncPill", () => {
  it("shows short ages and stays calm when fresh", () => {
    expect(syncPill("2030-12-10T11:47:00Z", now)).toEqual({
      label: "13m",
      stale: false,
    });
    expect(syncPill("2030-12-10T11:59:50Z", now)).toEqual({
      label: "now",
      stale: false,
    });
    expect(syncPill("2030-12-10T09:00:00Z", now)).toEqual({
      label: "3h",
      stale: false,
    });
  });
  it("turns amber when stale", () => {
    expect(syncPill("2030-12-09T09:00:00Z", now)).toEqual({
      label: "1d",
      stale: true,
    });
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
  const item = (error: string | null, lastSyncedAt: string | null = null): PlaidItem => ({
    itemId: "i",
    institutionName: "Bank",
    error,
    createdAt: "2030-01-01T00:00:00Z",
    status: "live",
    consentExpiresAt: null,
    lastSyncedAt,
    syncRequested: false,
    historyReady: true,
    newAccounts: false,
  });

  it("reads healthy syncs as an age", () => {
    const view = pillView(
      { plaid: ok("2030-12-10T11:47:00Z") },
      [item(null, "2030-12-10T11:47:00Z")],
      now,
      [],
      "2030-12-10",
    );
    expect(view).toEqual({ text: "13m", aria: "Last sync 13m", alert: false });
  });
  it("counts the last successful bank check, not a scheduled run that fetched nothing", () => {
    const view = pillView(
      { plaid: ok("2030-12-10T10:00:00Z") },
      [item(null, "2030-12-09T22:00:00Z")],
      now,
      [],
      "2030-12-10",
    );
    expect(view).toMatchObject({ text: "14h", alert: true });
  });
  it("flags a bank that needs a reconnect", () => {
    const view = pillView(
      { plaid: ok("2030-12-10T11:47:00Z") },
      [item("ITEM_LOGIN_REQUIRED", "2030-12-10T11:47:00Z")],
      now,
      [],
      "2030-12-10",
    );
    expect(view).toEqual({
      text: "13m",
      aria: "Last sync 13m, reconnect needed",
      alert: true,
    });
  });
  it("flags a failed sync without an age", () => {
    const failed = { ...ok("2030-12-10T11:47:00Z"), ok: false };
    expect(pillView({ plaid: failed }, [item(null)], now, [], "2030-12-10")).toEqual({
      text: "failed",
      aria: "Last sync failed",
      alert: true,
    });
  });
  it("ignores a fresh Monarch import when plaid is old", () => {
    const view = pillView(
      {
        plaid: ok("2029-11-01T00:00:00Z"),
        monarch: { ...ok("2030-12-10T11:59:50Z"), source: "monarch" },
      },
      [item(null, "2029-11-01T00:00:00Z")],
      now,
      [],
      "2030-12-10",
    );
    expect(view.text).toBe("404d");
    expect(view.alert).toBe(true);
  });
  it("says never when a bank is linked but nothing synced", () => {
    expect(pillView({}, [item(null)], now, [], "2030-12-10")).toEqual({
      text: "never",
      aria: "Never synced",
      alert: true,
    });
  });
  it("shows no age without linked banks, whatever the history says", () => {
    const stale = {
      plaid: ok("2030-12-10T11:47:00Z"),
      monarch: { ...ok("2030-12-10T11:59:50Z"), source: "monarch" as const },
    };
    expect(pillView(stale, [], now, [], "2030-12-10")).toEqual({
      text: "none",
      aria: "No linked sources",
      alert: false,
    });
  });
});

describe("pillView with stale accounts", () => {
  const bank = (lastSyncedAt: string): PlaidItem => ({
    itemId: "i",
    institutionName: "Bank",
    error: null,
    createdAt: "2030-01-01T00:00:00Z",
    status: "live",
    consentExpiresAt: null,
    lastSyncedAt,
    syncRequested: false,
    historyReady: true,
    newAccounts: false,
  });
  const loan = (institution: string): Account => ({
    id: "loan",
    source: "plaid",
    externalId: "loan",
    name: "Auto loan",
    institution,
    type: "loan",
    subtype: "",
    balanceCents: 0,
    updatedAt: "2030-12-02T00:00:00Z",
  });
  const fresh = "2030-12-10T11:47:00Z";

  it("alerts and counts an account whose bank has no fresh item", () => {
    const view = pillView({}, [bank(fresh)], now, [loan("Quarry Savings")], "2030-12-10");
    expect(view).toEqual({ text: "13m", aria: "Last sync 13m, 1 account stale", alert: true });
  });
  it("stays calm when the account's item is fresh", () => {
    const view = pillView({}, [bank(fresh)], now, [loan("Bank")], "2030-12-10");
    expect(view).toEqual({ text: "13m", aria: "Last sync 13m", alert: false });
  });
  it("adds the count after a failed sync", () => {
    const failed = {
      source: "plaid" as const,
      startedAt: fresh,
      finishedAt: fresh,
      ok: false,
      counts: {},
    };
    const view = pillView({ plaid: failed }, [bank(fresh)], now, [loan("Other")], "2030-12-10");
    expect(view.aria).toBe("Last sync failed, 1 account stale");
  });
});

describe("syncAge", () => {
  it("matches the pill label", () => {
    expect(syncAge("2030-12-10T10:30:00Z", now)).toBe("1h");
  });
});
