import { describe, expect, it, vi } from "vitest";
import * as dates from "../dates.ts";
import type { Transaction } from "../domain.ts";
import { tx, withSnapshot } from "../insights/testkit.ts";
import { listedRows } from "./listed.ts";

const withoutPostedPending = (rows: Transaction[]) =>
  listedRows(withSnapshot({ transactions: rows }), rows);

vi.mock("../dates.ts", async (original) => {
  const real = await original<typeof import("../dates.ts")>();
  return { ...real, daysBetween: vi.fn(real.daysBetween) };
});

const posted = (over = {}) => tx({ id: "posted", amountCents: -163, date: "2026-12-08", ...over });
const pending = (over = {}) =>
  tx({ id: "pending", amountCents: -163, date: "2026-12-08", pending: true, ...over });
const ids = (rows: ReturnType<typeof tx>[]) => withoutPostedPending(rows).map((t) => t.id);

describe("withoutPostedPending", () => {
  it("drops a pending row when a posted row has the same account, amount and day", () => {
    expect(ids([pending(), posted()])).toEqual(["posted"]);
  });

  it("drops it when the posted copy lands a day later, not a day earlier", () => {
    expect(ids([pending(), posted({ date: "2026-12-09" })])).toEqual(["posted"]);
    expect(ids([pending({ date: "2026-12-09" }), posted()])).toEqual(["pending", "posted"]);
  });

  it("keeps a pending row with no posted copy", () => {
    expect(ids([pending()])).toEqual(["pending"]);
  });

  it("keeps it when the account, amount or gap differs", () => {
    expect(ids([pending(), posted({ accountId: "a2" })])).toEqual(["pending", "posted"]);
    expect(ids([pending(), posted({ amountCents: -164 })])).toEqual(["pending", "posted"]);
    expect(ids([pending(), posted({ date: "2026-12-10" })])).toEqual(["pending", "posted"]);
  });

  it("lets one posted row cancel only one pending row", () => {
    expect(ids([pending({ id: "p1" }), pending({ id: "p2" }), posted()])).toEqual(["p2", "posted"]);
  });

  it("never drops a posted row", () => {
    expect(ids([posted({ id: "x" }), posted({ id: "y" })])).toEqual(["x", "y"]);
  });

  it("parses each date once, not once per pair of rows", () => {
    const same = Array.from({ length: 100 }, (_, i) =>
      posted({ id: `s${i}`, date: `2026-11-${String(1 + (i % 28)).padStart(2, "0")}` }),
    );
    const waiting = Array.from({ length: 20 }, (_, i) =>
      pending({ id: `w${i}`, date: "2026-12-20" }),
    );
    vi.mocked(dates.daysBetween).mockClear();
    expect(ids([...same, ...waiting])).toHaveLength(120);
    expect(dates.daysBetween).not.toHaveBeenCalled();
  });

  it("reads no date of a posted row whose amount nothing is waiting on", () => {
    let reads = 0;
    const other = {
      ...posted({ id: "other", amountCents: -900 }),
      get date() {
        reads += 1;
        return "2026-12-08";
      },
    };
    expect(ids([other, pending(), posted()])).toEqual(["other", "posted"]);
    expect(reads).toBe(0);
  });

  it("gives a new list when nothing is waiting, so a caller may sort it", () => {
    const rows = [posted()];
    expect(withoutPostedPending(rows)).not.toBe(rows);
  });
});
