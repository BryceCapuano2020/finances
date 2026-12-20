import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The web tests run in node with no DOM. This stand-in runs effects at once
// and keeps state in one cell, so the hook's own logic is what gets tested.
const cell: { value: unknown } = { value: null };
vi.mock("react", () => ({
  useState: (initial: unknown) => [
    cell.value ?? initial,
    (next: unknown) => {
      cell.value = next;
    },
  ],
  useEffect: (run: () => void) => {
    run();
  },
}));
vi.mock("../data.tsx", () => ({ useData: () => ({ demo: false }) }));
const getJson = vi.fn();
vi.mock("../api.ts", () => ({ getJson: (path: string) => getJson(path) }));

import { useConnectionName } from "./useConnectionName.ts";

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("useConnectionName", () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);

  beforeEach(() => {
    cell.value = null;
    unhandled.length = 0;
    getJson.mockReset();
    process.on("unhandledRejection", onUnhandled);
  });
  afterEach(() => {
    process.off("unhandledRejection", onUnhandled);
  });

  it("gives a null name and no unhandled rejection when the reply is not a list", async () => {
    getJson.mockResolvedValue({});
    useConnectionName("c1", false);
    await settle();
    expect(unhandled).toEqual([]);
    expect(useConnectionName("c1", false)).toBeNull();
  });

  it("handles a rejected request", async () => {
    getJson.mockRejectedValue(new Error("offline"));
    useConnectionName("c1", false);
    await settle();
    expect(unhandled).toEqual([]);
    expect(useConnectionName("c1", false)).toBeNull();
  });

  it("returns the name of the matching connection", async () => {
    getJson.mockResolvedValue([{ id: "c1", client_name: "Test Agent" }]);
    useConnectionName("c1", false);
    await settle();
    expect(useConnectionName("c1", false)).toBe("Test Agent");
  });
});
