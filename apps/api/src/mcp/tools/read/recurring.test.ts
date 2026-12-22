import { DEMO_TODAY, demoSnapshot, liveStreams, yearlyCents } from "@finances/core";
import { expect, it } from "vitest";
import { call, readContext } from "../../../../test/mcp-read.ts";
import { getRecurring } from "./recurring.ts";
import { validateOutput } from "./testing.ts";

type Stream = {
  stream_key: string;
  merchant: string;
  amount_cents: number;
  yearly_cents: number;
  next_date: string | null;
  decision?: string;
};
const streams = (data: Record<string, unknown>) => data.rows as Stream[];

it("lists the live streams the app lists, without dismissed ones", async () => {
  const { data } = await call(getRecurring, {});
  const live = liveStreams(demoSnapshot().recurring, DEMO_TODAY).filter((s) => s.id !== "r-gym");
  expect(new Set(streams(data).map((s) => s.stream_key))).toEqual(new Set(live.map((s) => s.id)));
  const rent = streams(data).find((s) => s.stream_key === "r-rent");
  expect(rent).toMatchObject({
    merchant: "Maple Property Mgmt",
    amount_cents: -200_000,
    yearly_cents: yearlyCents({ cadence: "monthly", amountCents: -200_000 }),
    next_date: "2027-01-01",
  });
  expect(validateOutput(getRecurring, data)).toBeNull();
});

it("includes dismissed streams with their decision when asked", async () => {
  const { data } = await call(getRecurring, { include_dismissed: true });
  expect(streams(data).find((s) => s.stream_key === "r-gym")).toMatchObject({
    decision: "rejected",
  });
});

it("orders by yearly cost, largest first", async () => {
  const { data } = await call(getRecurring, {});
  const costs = streams(data).map((s) => Math.abs(s.yearly_cents));
  expect(costs).toEqual([...costs].sort((a, b) => b - a));
});

it("gives a bill's status and due date, as the bill detail does", async () => {
  const { data } = await call(getRecurring, {});
  const rent = streams(data).find((s) => s.stream_key === "r-rent") as Record<string, unknown>;
  expect(rent.bill_status).toMatch(/^(paid|late|upcoming)$/);
  expect(rent.bill_due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(validateOutput(getRecurring, data)).toBeNull();
});

it("gives a status and due date for a bill marked by hand, found by its stream", async () => {
  const snapshot = demoSnapshot();
  snapshot.recurring.push({
    id: "r-marked-club",
    merchant: "Synthetic Club",
    cadence: "monthly",
    amountCents: -4_000,
    accountId: null,
    categoryId: null,
    lastDate: null,
    nextDate: `${DEMO_TODAY.slice(0, 7)}-28`,
    confirmed: true,
  });
  const { data } = await call(getRecurring, {}, readContext({ snapshot }));
  const club = streams(data).find((s) => s.stream_key === "r-marked-club") as Record<
    string,
    unknown
  >;
  expect(club.bill_status).toMatch(/^(paid|late|upcoming)$/);
  expect(club.bill_due_date).toBe(`${DEMO_TODAY.slice(0, 7)}-28`);
  expect(validateOutput(getRecurring, data)).toBeNull();
});
