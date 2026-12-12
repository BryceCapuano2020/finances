import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { DatedBalance } from "../domain.ts";
import { account } from "../insights/testkit.ts";
import { netWorthSeries } from "./index.ts";
import { smoothDips } from "./smooth.ts";

const daily = (values: number[], start = "2026-12-01"): DatedBalance[] =>
  values.map((balanceCents, i) => ({ accountId: "a", date: addDays(start, i), balanceCents }));

const values = (rows: DatedBalance[]) => rows.map((r) => r.balanceCents);

describe("smoothDips", () => {
  it("returns nothing for no balances", () => {
    expect(smoothDips([])).toEqual([]);
  });

  it("connects a one-day dip", () => {
    expect(values(smoothDips(daily([100000, 100000, 20000, 100000])))).toEqual([
      100000, 100000, 100000, 100000,
    ]);
  });

  it("connects the dots across a three-day dip", () => {
    expect(values(smoothDips(daily([100000, 0, 0, 0, 102000])))).toEqual([
      100000, 100500, 101000, 101500, 102000,
    ]);
  });

  it("rounds interpolated values to whole cents", () => {
    expect(values(smoothDips(daily([100000, 0, 100001])))).toEqual([100000, 100001, 100001]);
  });

  it("interpolates by date when rows skip days", () => {
    const rows = [
      { accountId: "a", date: "2026-12-01", balanceCents: 100000 },
      { accountId: "a", date: "2026-12-02", balanceCents: 0 },
      { accountId: "a", date: "2026-12-04", balanceCents: 103000 },
    ];
    expect(values(smoothDips(rows))).toEqual([100000, 101000, 103000]);
  });

  it("keeps a four-day dip", () => {
    const rows = daily([100000, 20000, 20000, 20000, 20000, 100000]);
    expect(smoothDips(rows)).toEqual(rows);
  });

  it("keeps a drop that does not recover", () => {
    const rows = daily([100000, 20000, 20000, 20000]);
    expect(smoothDips(rows)).toEqual(rows);
  });

  it("keeps a drop that returns only part of the way", () => {
    const rows = daily([100000, 20000, 90000]);
    expect(smoothDips(rows)).toEqual(rows);
  });

  it("keeps a wobble under 10 percent", () => {
    const rows = daily([100000, 95000, 100000]);
    expect(smoothDips(rows)).toEqual(rows);
  });

  it("keeps a drop under $500 unless it goes to zero", () => {
    const small = daily([30000, 20000, 30000]);
    expect(smoothDips(small)).toEqual(small);
    expect(values(smoothDips(daily([30000, 0, 30000])))).toEqual([30000, 30000, 30000]);
  });

  it("replaces at exactly 10 percent and $500", () => {
    expect(values(smoothDips(daily([500000, 450000, 500000])))).toEqual([500000, 500000, 500000]);
    expect(values(smoothDips(daily([500000, 450001, 500000])))).toEqual([500000, 450001, 500000]);
  });

  it("accepts a return within 3 percent", () => {
    expect(values(smoothDips(daily([100000, 20000, 97000])))).toEqual([100000, 98500, 97000]);
    expect(values(smoothDips(daily([100000, 20000, 96999])))).toEqual([100000, 20000, 96999]);
  });

  it("treats a liability dip in absolute terms", () => {
    expect(values(smoothDips(daily([-100000, 0, -100000])))).toEqual([-100000, -100000, -100000]);
    expect(values(smoothDips(daily([-100000, -20000, -100000])))).toEqual([
      -100000, -100000, -100000,
    ]);
  });

  it("does not flatten a rise", () => {
    const rows = daily([100000, 500000, 100000]);
    expect(smoothDips(rows)).toEqual(rows);
  });

  it("keeps dates and does not change the input", () => {
    const rows = daily([100000, 20000, 100000]);
    const smoothed = smoothDips(rows);
    expect(smoothed.map((r) => r.date)).toEqual(rows.map((r) => r.date));
    expect(rows[1]?.balanceCents).toBe(20000);
  });

  it("measures the dip by days, so a long gap before recovery is kept", () => {
    const rows = [
      ...daily([100000]),
      { accountId: "a", date: "2026-12-02", balanceCents: 20000 },
      { accountId: "a", date: "2026-12-10", balanceCents: 100000 },
    ];
    expect(smoothDips(rows)).toEqual(rows);
  });
});

describe("netWorthSeries with dips", () => {
  it("smooths each account on its own", () => {
    const input = {
      accounts: [account({ id: "a" }), account({ id: "monarch:history-1" })],
      balances: [
        ...daily([100000, 0, 100000]),
        ...[100000, 100000, 100000].map((balanceCents, i) => ({
          accountId: "monarch:history-1",
          date: addDays("2026-12-01", i),
          balanceCents,
        })),
      ],
      transactions: [],
    };
    const series = netWorthSeries(input, "2026-12-01", "2026-12-03", { backfill: false });
    expect(series.map((p) => p.assetsCents)).toEqual([200000, 200000, 200000]);
  });
});
