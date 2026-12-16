import { describe, expect, it } from "vitest";
import { fedLabel, itemView, needsAttention, type PlaidItem, syncedAgo } from "./plaid.ts";

const NOW = Date.parse("2030-12-10T12:00:00Z");

const item = (over: Partial<PlaidItem> = {}): PlaidItem => ({
  itemId: "1",
  institutionName: "Bank",
  error: null,
  createdAt: "2030-12-01T00:00:00Z",
  status: "live",
  consentExpiresAt: null,
  lastSyncedAt: "2030-12-10T11:48:00Z",
  syncRequested: false,
  historyReady: true,
  newAccounts: false,
  ...over,
});

describe("itemView", () => {
  it("is synced with an age", () => {
    expect(itemView(item(), NOW)).toMatchObject({
      kind: "synced",
      label: "Synced",
      tone: "pos",
      metaLabel: "Last synced",
      meta: "12 minutes ago",
    });
  });
  it("gathers history with progress while the history is not ready", () => {
    const view = itemView(
      item({ status: "preview", historyReady: false, historyPercent: 42 }),
      NOW,
    );
    expect(view).toMatchObject({ kind: "gathering", meta: "42%", percent: 42 });
  });
  it("gathers without a percent when none is known", () => {
    expect(itemView(item({ status: "preview", historyReady: false }), NOW)).toMatchObject({
      meta: "Gathering",
      percent: null,
    });
  });
  it("is ready to review once the history is ready", () => {
    expect(itemView(item({ status: "preview" }), NOW)).toMatchObject({
      kind: "ready",
      metaLabel: "History",
      meta: "Loaded",
    });
  });
  it("shows a link that is still moving history as linking", () => {
    expect(itemView(item({ status: "linking" }), NOW)).toMatchObject({
      kind: "linking",
      label: "Linking",
      tone: "accent",
      metaLabel: "History",
      meta: "Moving",
    });
  });
  it("asks for a sign in on a login error", () => {
    expect(itemView(item({ error: "ITEM_LOGIN_REQUIRED" }), NOW)).toMatchObject({
      kind: "signin",
      label: "Sign in needed",
    });
  });
  it("never shows a raw error code", () => {
    expect(itemView(item({ error: "SOME_NEW_CODE" }), NOW).label).toBe("Sign in needed");
  });
  it("names an outage", () => {
    expect(itemView(item({ error: "INSTITUTION_DOWN" }), NOW)).toMatchObject({
      kind: "down",
      tone: "neg",
    });
  });
  it("shows the date consent expires", () => {
    expect(itemView(item({ consentExpiresAt: "2030-12-21T00:00:00Z" }), NOW)).toMatchObject({
      kind: "expires",
      label: "Expires Dec 21",
    });
  });
  it("ignores an expiry in the past", () => {
    expect(itemView(item({ consentExpiresAt: "2030-12-01T00:00:00Z" }), NOW).kind).toBe("synced");
  });
  it("is paused", () => {
    expect(itemView(item({ status: "paused" }), NOW).kind).toBe("paused");
  });
  it("is revoked, ahead of every other state", () => {
    expect(itemView(item({ status: "paused", error: "USER_PERMISSION_REVOKED" }), NOW).kind).toBe(
      "revoked",
    );
  });
});

describe("needsAttention", () => {
  it("flags sign in, expiry and outage", () => {
    expect(needsAttention(item({ error: "ITEM_LOGIN_REQUIRED" }), NOW)).toBe(true);
    expect(needsAttention(item({ error: "INSTITUTION_DOWN" }), NOW)).toBe(true);
    expect(needsAttention(item({ consentExpiresAt: "2030-12-21T00:00:00Z" }), NOW)).toBe(true);
  });
  it("leaves synced, paused and review alone", () => {
    expect(needsAttention(item(), NOW)).toBe(false);
    expect(needsAttention(item({ status: "paused" }), NOW)).toBe(false);
    expect(needsAttention(item({ status: "preview" }), NOW)).toBe(false);
  });
});

describe("syncedAgo", () => {
  it("says never without a time", () => {
    expect(syncedAgo(null, NOW)).toBe("Never");
  });
  it("counts hours and days", () => {
    expect(syncedAgo("2030-12-10T09:00:00Z", NOW)).toBe("3 hours ago");
    expect(syncedAgo("2030-12-07T12:00:00Z", NOW)).toBe("3 days ago");
  });
  it("uses a 12 hour clock for yesterday", () => {
    const noon = new Date(2030, 11, 10, 12).getTime();
    expect(syncedAgo(new Date(2030, 11, 9, 6, 2).toISOString(), noon)).toBe("Yesterday, 6:02 AM");
  });
  it("says just now under a minute", () => {
    expect(syncedAgo("2030-12-10T11:59:40Z", NOW)).toBe("Just now");
  });
});

describe("fedLabel", () => {
  it("counts open accounts", () => {
    expect(fedLabel([{ name: "A" }, { name: "B" }])).toEqual({ text: "2 accounts", title: "A, B" });
  });
  it("counts closed accounts too", () => {
    expect(fedLabel([{ name: "A" }, { name: "B", closedOn: "2030-01-01" }]).text).toBe(
      "1 account, 1 closed",
    );
  });
  it("shows only the closed count when none are open", () => {
    expect(fedLabel([{ name: "B", closedOn: "2030-01-01" }]).text).toBe("1 closed");
  });
  it("is empty without accounts", () => {
    expect(fedLabel([]).text).toBe("");
  });
});
