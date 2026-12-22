import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getJson = vi.fn();
const writesSent = vi.fn(() => 0);
vi.mock("../api.ts", () => ({ getJson, writesSent }));

vi.resetModules();
const { startFirstTransactions, takeFirstTransactions, transactionsPath } = await import(
  "./firstTransactions.ts"
);

afterAll(() => {
  vi.doUnmock("../api.ts");
  vi.resetModules();
});

const TODAY = "2026-12-20";
const open = (path: string, search = "") => ({ path, params: new URLSearchParams(search) });

describe("transactionsPath", () => {
  it("fills the default range and page size", () => {
    expect(transactionsPath("", TODAY)).toBe(
      "/api/transactions?from=2000-01-01&to=2026-12-20&limit=500",
    );
  });

  it("keeps the filters and adds the cursor", () => {
    const after = { date: "2026-11-02", id: "t9" } as Parameters<typeof transactionsPath>[2];
    expect(transactionsPath("text=cafe", TODAY, after)).toBe(
      "/api/transactions?text=cafe&from=2000-01-01&to=2026-12-20&limit=500&before=2026-11-02%7Ct9",
    );
  });
});

describe("first transactions read", () => {
  beforeEach(() => {
    getJson.mockReset();
    getJson.mockResolvedValue([]);
    writesSent.mockReturnValue(0);
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("starts only on the transactions route", () => {
    startFirstTransactions(open("/spending"), TODAY, false);
    expect(getJson).not.toHaveBeenCalled();
  });

  it("starts nothing in the demo", () => {
    startFirstTransactions(open("/spending/transactions"), TODAY, true);
    expect(getJson).not.toHaveBeenCalled();
  });

  it("hands the read to the screen once, for the same page only", () => {
    startFirstTransactions(open("/spending/transactions", "q=cafe"), TODAY, false);
    const path = transactionsPath("text=cafe", TODAY);
    expect(getJson).toHaveBeenCalledWith(path);
    expect(takeFirstTransactions(path)).not.toBeNull();
    expect(takeFirstTransactions(path)).toBeNull();
  });

  it("does not hand over a read for a different page", () => {
    startFirstTransactions(open("/spending/transactions", "q=cafe"), TODAY, false);
    expect(takeFirstTransactions(transactionsPath("", TODAY))).toBeNull();
  });

  it("drops a read nobody took in time", () => {
    startFirstTransactions(open("/spending/transactions"), TODAY, false);
    vi.advanceTimersByTime(61_000);
    expect(takeFirstTransactions(transactionsPath("", TODAY))).toBeNull();
  });

  it("does not leave a failed early read unhandled", async () => {
    getJson.mockRejectedValue(new Error("down"));
    startFirstTransactions(open("/spending/transactions"), TODAY, false);
    await expect(takeFirstTransactions(transactionsPath("", TODAY))).rejects.toThrow("down");
  });

  it("starts nothing when the screen will show a counted month from the snapshot", () => {
    startFirstTransactions(open("/spending/transactions", "counted=2026-11"), TODAY, false);
    expect(getJson).not.toHaveBeenCalled();
  });

  it("forgets a failed early read, so the screen asks again", async () => {
    getJson.mockRejectedValue(new Error("down"));
    startFirstTransactions(open("/spending/transactions"), TODAY, false);
    await vi.runAllTimersAsync();
    expect(takeFirstTransactions(transactionsPath("", TODAY))).toBeNull();
  });

  it("drops rows read before a write", () => {
    startFirstTransactions(open("/spending/transactions"), TODAY, false);
    writesSent.mockReturnValue(1);
    expect(takeFirstTransactions(transactionsPath("", TODAY))).toBeNull();
  });
});
