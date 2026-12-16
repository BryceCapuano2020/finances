import { describe, expect, it } from "vitest";
import { type WaitingItem, waitingBanks } from "./waiting.ts";

const item = (over: Partial<WaitingItem> & { itemId: string }): WaitingItem => ({
  status: "preview",
  historyReady: true,
  createdAt: "2030-04-01T00:00:00Z",
  ...over,
});

describe("waitingBanks", () => {
  it.each([
    ["preview", true, "Review"],
    ["preview", false, null],
    ["linking", true, "Finish linking"],
    ["linking", false, "Finish linking"],
    ["live", true, null],
    ["live", false, null],
    ["paused", true, null],
    ["paused", false, null],
  ] as const)("%s with history ready %s gives %s", (status, historyReady, button) => {
    const waiting = waitingBanks([item({ itemId: "a", status, historyReady })]);
    expect(waiting.map((w) => w.button)).toEqual(button ? [button] : []);
  });

  it("returns waiting banks in createdAt order", () => {
    const waiting = waitingBanks([
      item({ itemId: "late", createdAt: "2030-04-03T00:00:00Z" }),
      item({ itemId: "mid", status: "linking", createdAt: "2030-04-02T00:00:00Z" }),
      item({ itemId: "early", createdAt: "2030-04-01T00:00:00Z" }),
      item({ itemId: "live", status: "live", createdAt: "2030-03-01T00:00:00Z" }),
    ]);
    expect(waiting.map((w) => w.itemId)).toEqual(["early", "mid", "late"]);
  });

  it("keeps the caller's other fields on each row", () => {
    const rows = waitingBanks([{ ...item({ itemId: "a" }), institutionName: "Juniper Bank" }]);
    expect(rows[0]?.institutionName).toBe("Juniper Bank");
  });
});
