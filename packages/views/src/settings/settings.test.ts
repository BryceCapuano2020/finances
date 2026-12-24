import { describe, expect, it } from "vitest";
import { settingsViews } from "./index.ts";

const context = { snapshot: { accounts: [] }, today: "2030-01-15" } as never;
const nowMs = Date.parse("2030-01-15T12:00:00Z");
const shown = (name: string, params: Record<string, unknown>) =>
  settingsViews[name]?.(context, params) as Record<string, any>;

const agent = {
  id: "c1",
  client_id: "a",
  client_name: "Example Agent",
  scopes: ["ledger:read", "ledger:write"],
  daily_row_cap: 5000,
  rows_today: 4500,
  created_at: "2030-01-02T12:00:00Z",
  last_used_at: "2030-01-15T11:00:00Z",
};

describe("agents", () => {
  it("shows access, use and the daily cap", () => {
    const [row] = shown("agents", { body: JSON.stringify([agent]), nowMs }).rows;
    expect(row).toMatchObject({
      name: "Example Agent",
      write: true,
      access: "Read and write",
      lastUsed: "1 h ago",
      connected: "Jan 2",
      cap: "5,000",
      used: "4,500",
      paused: false,
    });
  });

  it("calls a zero cap paused and a read grant read only", () => {
    const list = [
      { ...agent, daily_row_cap: 0 },
      { ...agent, id: "c2", scopes: ["ledger:read"], last_used_at: null },
    ];
    const rows = shown("agents", { body: JSON.stringify(list), nowMs }).rows;
    expect(rows[0].paused).toBe(true);
    expect(rows[1]).toMatchObject({ access: "Read", lastUsed: "Never", write: false });
  });

  it("invents agents only in demo", () => {
    expect(shown("agents", { demo: true }).rows.length).toBeGreaterThan(0);
    expect(shown("agents", {}).rows).toEqual([]);
  });

  it("says why a typed cap is refused", () => {
    expect(shown("agentCap", { text: "1,200" })).toEqual({ cap: 1200, problem: null });
    expect(shown("agentCap", { text: "-1" })).toEqual({ cap: null, problem: "0 or more" });
    expect(shown("agentCap", { text: "2.5" })).toEqual({ cap: null, problem: "Whole number" });
    expect(shown("agentCap", { text: "200000" })).toEqual({ cap: null, problem: "Max 100,000" });
  });
});

describe("sync status", () => {
  it("has nothing linked", () => {
    expect(shown("syncStatus", { items: '{"items":[]}', syncs: "{}", nowMs })).toEqual({
      text: "none",
      detail: "No linked sources",
      alert: false,
      notes: [],
    });
  });

  it("lists the reasons behind the age so a phone can print them", () => {
    const items = [
      {
        itemId: "i1",
        institutionName: "Example Bank",
        status: "live",
        error: "ITEM_LOGIN_REQUIRED",
        lastSyncedAt: "2030-01-15T11:48:00Z",
      },
    ];
    const view = shown("syncStatus", { items: JSON.stringify({ items }), syncs: "{}", nowMs });
    expect(view.notes).toEqual(["Reconnect needed"]);
  });

  it("reads the bank list as the server sends it", () => {
    const bank = {
      itemId: "i1",
      status: "live",
      error: null,
      lastSyncedAt: "2030-01-15T11:00:00Z",
    };
    const items = JSON.stringify({ items: [bank] });
    expect(shown("syncStatus", { items, syncs: "{}", nowMs }).text).toBe("1h");
  });

  it("applies a cap typed in demo", () => {
    const [row] = shown("agents", { demo: true, nowMs, caps: { conn1: 0 } }).rows;
    expect(row).toMatchObject({ cap: "0", paused: true });
  });

  it("shows a linked bank in demo", () => {
    expect(shown("syncStatus", { demo: true }).text).not.toBe("none");
  });
});
