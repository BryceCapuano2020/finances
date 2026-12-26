import { demoSnapshot, type ScheduleEntry, scheduleView, type Transaction } from "@finances/core";
import type { Page } from "@playwright/test";
import { openLive, respond } from "./liveApi.ts";

const monthly = (day: number) => ({ every: "month", interval: 1, day }) as const;

const subscription = (
  id: string,
  name: string,
  cents: number,
  anchor: string,
  cadence: ScheduleEntry["cadence"],
  over: Partial<ScheduleEntry> = {},
): ScheduleEntry => ({
  id,
  kind: "subscription",
  name,
  payees: [name],
  categoryId: "shopping",
  accountId: null,
  amountCents: cents,
  amountVaries: false,
  amountFrom: null,
  cadence,
  anchor,
  endsOn: null,
  state: "confirmed",
  strength: null,
  dismissedEdits: [],
  ...over,
});

const paid = (name: string, dates: string[], cents: number): Transaction[] =>
  dates.map((date, i) => ({
    id: `sub-${name}-${i}`,
    accountId: "checking",
    date,
    amountCents: cents,
    merchant: name,
    rawDescription: name.toUpperCase(),
    categoryId: "shopping",
    notes: "",
    pending: false,
    reviewed: true,
  }));

const LONG_NAME =
  "The Extraordinarily Long Neighborhood Film And Sound Archive Membership Cooperative";

export const world = (subscriptions: boolean, long = false, together = false) => {
  const base = demoSnapshot();
  const months = [...Array(15)].map((_, i) =>
    new Date(Date.UTC(2025, 9 + i, 6)).toISOString().slice(0, 10),
  );
  const archive = long ? LONG_NAME : "Harbor Film Club";
  const added = [
    subscription("s-club", archive, -1_400, "2027-01-06", monthly(6)),
    subscription("s-cloud", "Cloudshelf", -299, "2026-12-18", monthly(18), {
      categoryId: together ? "streaming" : "shopping",
    }),
    subscription("s-domain", "Northfield Domains", -2_200, "2027-03-02", {
      every: "month",
      interval: 12,
      day: 2,
    }),
    subscription("s-old", "Paper Weekly", -900, "2026-06-01", monthly(1), {
      endsOn: "2026-06-30",
    }),
  ];
  const bills = (base.schedule ?? []).filter((e) => e.id !== "r-streaming");
  const streaming = (base.schedule ?? []).find((e) => e.id === "r-streaming") as ScheduleEntry;
  return {
    ...base,
    schedule: subscriptions
      ? [...bills, { ...streaming, kind: "subscription" as const }, ...added]
      : bills,
    transactions: [
      ...base.transactions,
      ...(subscriptions ? [...paid(archive, months, -1_400)] : []),
    ],
  };
};

export const openWorld = async (page: Page, route: string, snapshot = world(true)) => {
  const view = scheduleView(
    snapshot.schedule ?? [],
    snapshot.transactions,
    { from: "2026-12-01", to: "2026-12-31" },
    snapshot.asOf,
    snapshot.categories,
  );
  await openLive(page, route, {
    "GET /api/snapshot": respond(200, snapshot),
    "GET /api/schedule": respond(200, view),
  });
};
