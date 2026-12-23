import { describe, expect, it } from "vitest";
import { moveBackfillChoice, netWorthByAccountPath } from "./netWorthQuery.ts";

describe("netWorthByAccountPath", () => {
  it("asks for the saved switch on a load and names it on a toggle", () => {
    expect(netWorthByAccountPath("2000-01-01", "2030-12-10")).toBe(
      "/api/net-worth?from=2000-01-01&to=2030-12-10&backfill=saved&accounts=1",
    );
    expect(netWorthByAccountPath("2000-01-01", "2030-12-10", true)).toBe(
      "/api/net-worth?from=2000-01-01&to=2030-12-10&backfill=1&accounts=1",
    );
    expect(netWorthByAccountPath("2000-01-01", "2030-12-10", false)).toBe(
      "/api/net-worth?from=2000-01-01&to=2030-12-10&backfill=0&accounts=1",
    );
  });
});

describe("the old browser copy of the switch", () => {
  const kept = (initial: Record<string, string>) => {
    const data = { ...initial };
    return {
      data,
      getItem: (k: string) => data[k] ?? null,
      removeItem: (k: string) => {
        delete data[k];
      },
    };
  };

  it("moves an off choice to the preference once, then goes", async () => {
    const store = kept({ "finances-backfill": "false" });
    const saved: boolean[] = [];
    await moveBackfillChoice(store, async (on) => void saved.push(on));
    await moveBackfillChoice(store, async (on) => void saved.push(on));
    expect(saved).toEqual([false]);
    expect(store.data).toEqual({});
  });

  it("drops an on choice without writing", async () => {
    const store = kept({ "finances-backfill": "true" });
    const saved: boolean[] = [];
    await moveBackfillChoice(store, async (on) => void saved.push(on));
    expect(saved).toEqual([]);
    expect(store.data).toEqual({});
  });

  it("keeps the copy when the save fails, so the next load tries again", async () => {
    const store = kept({ "finances-backfill": "false" });
    await moveBackfillChoice(store, async () => {
      throw new Error("offline");
    });
    expect(store.data).toEqual({ "finances-backfill": "false" });
  });
});
