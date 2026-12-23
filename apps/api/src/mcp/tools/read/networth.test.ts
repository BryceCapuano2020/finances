import { addDays, DEMO_TODAY, demoSnapshot, headlineFigures } from "@finances/core";
import { expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call } from "../../../../test/mcp-read.ts";
import { getNetWorth } from "./networth.ts";

type Point = { date: string; net_worth_cents: number };
const series = (data: Record<string, unknown>) => data.series as Point[];

it("ends the series on the net worth the app shows", async () => {
  const { data } = await call(getNetWorth, { from: "2025-12-01", to: DEMO_TODAY });
  const core = headlineFigures({ ...demoSnapshot(), asOf: DEMO_TODAY }, DEMO_TODAY);
  expect(series(data).at(-1)).toEqual({ date: DEMO_TODAY, net_worth_cents: core.netWorthCents });
  expect(validateOutput(getNetWorth, data)).toBeNull();
});

it("keeps one point a month by default and every point for day", async () => {
  const month = await call(getNetWorth, { from: "2025-12-01", to: DEMO_TODAY });
  expect(series(month.data)).toHaveLength(13);
  const day = await call(getNetWorth, { from: "2026-01-01", to: DEMO_TODAY, interval: "day" });
  expect(series(day.data)).toHaveLength(13);
});

it("totals open accounts by type and leaves out hidden and closed ones", async () => {
  const { data } = await call(getNetWorth, { from: DEMO_TODAY, to: DEMO_TODAY });
  const groups = data.groups as { group: string; total_cents: number }[];
  const core = headlineFigures({ ...demoSnapshot(), asOf: DEMO_TODAY }, DEMO_TODAY);
  expect(groups.reduce((sum, g) => sum + g.total_cents, 0)).toBe(core.netWorthCents);
  expect(groups.map((g) => g.group)).not.toContain("monarch:history-1");
});

it("lists the accounts of each group when detailed", async () => {
  const { data } = await call(getNetWorth, {
    from: DEMO_TODAY,
    to: DEMO_TODAY,
    response_format: "detailed",
  });
  expect((data.groups as { accounts: unknown[] }[])[0]?.accounts.length).toBeGreaterThan(0);
  expect(validateOutput(getNetWorth, data)).toBeNull();
});

it("refuses day points over more than a year", async () => {
  const result = await call(getNetWorth, { from: "2025-01-01", to: DEMO_TODAY, interval: "day" });
  expect(result.data).toMatchObject({ error: { code: "invalid_input" } });
});

it("pages the series", async () => {
  const first = await call(getNetWorth, { from: "2025-12-01", to: DEMO_TODAY, limit: 5 });
  expect(series(first.data)).toHaveLength(5);
  const second = await call(getNetWorth, {
    from: "2025-12-01",
    to: DEMO_TODAY,
    limit: 5,
    cursor: first.data.next_cursor,
  });
  expect(series(second.data)[0]?.date).toBe("2026-05-01");
});

it("defaults to the year ending today", async () => {
  const given = await call(getNetWorth, { from: addDays(DEMO_TODAY, -365), to: DEMO_TODAY });
  const { data, isError } = await call(getNetWorth, {});
  expect(isError).toBeUndefined();
  expect(data).toEqual(given.data);
  expect(getNetWorth.input.to?.description).toContain("today");
});
