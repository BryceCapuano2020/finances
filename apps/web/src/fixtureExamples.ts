import type { ScheduleEntry, Snapshot, Transaction } from "@finances/core";

const example = (
  id: string,
  name: string,
  amountCents: number,
  anchor: string,
  extra: Partial<ScheduleEntry>,
): ScheduleEntry => ({
  id: `r-${id}`,
  kind: "bill",
  name,
  payees: [name],
  categoryId: "streaming",
  accountId: "card1",
  amountCents,
  amountVaries: false,
  amountFrom: null,
  cadence: { every: "month", interval: 1, day: Number(anchor.slice(8)) },
  anchor,
  endsOn: null,
  state: "confirmed",
  strength: null,
  dismissedEdits: [],
  ...extra,
});

const EXAMPLES: ScheduleEntry[] = [
  example("cable", "Harbor Cable", -6_000, "2026-08-05", {
    categoryId: "internet",
    accountId: "checking",
    state: "suggested",
    strength: "strong",
  }),
  example("arcade", "Pixel Arcade", -900, "2026-09-23", {
    kind: "subscription",
    state: "suggested",
    strength: "strong",
  }),
  example("cabin", "Lakeside Cabin", -20_000, "2026-11-20", {
    categoryId: "travel",
    state: "suggested",
    strength: "weak",
  }),
  example("paper", "Paper Route", -1_800, "2026-03-12", {
    categoryId: null,
    accountId: "checking",
    endsOn: "2026-08-31",
  }),
  example("vault", "Cloud Vault", -200, "2026-08-14", { kind: "subscription" }),
  example("gazette", "Daily Gazette", -1_500, "2026-06-15", { kind: "subscription" }),
  example("lumen", "Lumen Music", -1_100, "2026-06-12", { kind: "subscription" }),
];

const PAST: [string, string, string, number, string[]][] = [
  ["Harbor Cable", "checking", "internet", -6_000, ["2026-08-05", "2026-09-05", "2026-10-05"]],
  ["Pixel Arcade", "card1", "streaming", -900, ["2026-09-23", "2026-10-23", "2026-11-23"]],
  ["Cloud Vault", "card1", "streaming", -200, ["2026-08-14", "2026-09-14"]],
  ["Cloud Vault", "card1", "streaming", -300, ["2026-10-14", "2026-11-14"]],
  ["Daily Gazette", "card1", "streaming", -1_500, ["2026-06-15", "2026-07-15", "2026-08-15"]],
  ["Lumen Music", "card1", "streaming", -1_100, ["2026-06-12", "2026-07-12", "2026-08-12"]],
  ["Lumen Audio", "card1", "streaming", -1_100, ["2026-09-12", "2026-10-12", "2026-11-12"]],
];

const past = (): Transaction[] =>
  PAST.flatMap(([merchant, accountId, categoryId, amountCents, dates]) =>
    dates.map((date) => ({
      id: `example:${merchant}:${date}`,
      accountId,
      date,
      amountCents,
      merchant,
      rawDescription: merchant.toUpperCase(),
      categoryId,
      notes: "",
      pending: false,
      reviewed: true,
    })),
  );

export const withExamples = (snapshot: Snapshot): Snapshot => ({
  ...snapshot,
  schedule: [...(snapshot.schedule ?? []), ...EXAMPLES],
  transactions: [...snapshot.transactions, ...past()],
});
