import type { ScheduleEntry } from "../schedule/index.ts";

type Row = [
  id: string,
  name: string,
  categoryId: string,
  cents: number,
  anchor: string,
  cadence: ScheduleEntry["cadence"],
];

const monthly = (day: number) => ({ every: "month", interval: 1, day }) as const;

const ROWS: Row[] = [
  ["rent", "Maple Property Mgmt", "rent", -200_000, "2027-01-01", monthly(1)],
  ["utilities", "City Power & Gas", "utilities", -8_711, "2027-01-09", monthly(9)],
  ["gym", "Ironworks Gym", "gym", -12_995, "2027-01-03", monthly(3)],
  ["internet", "Fastlane Internet", "internet", -5_500, "2027-01-08", monthly(8)],
  ["streaming", "StreamBox", "streaming", -1_599, "2026-12-22", monthly(22)],
  [
    "insurance",
    "Shield Insurance",
    "insurance",
    -45_000,
    "2026-12-20",
    { every: "month", interval: 3, day: 20 },
  ],
  ["pay", "Northwind Payroll", "paycheck", 320_000, "2026-12-16", { every: "week", interval: 2 }],
];

const settled: ScheduleEntry[] = ROWS.map(
  ([id, name, categoryId, amountCents, anchor, cadence]) => ({
    id: `r-${id}`,
    kind: amountCents > 0 ? "paycheck" : "bill",
    name,
    payees: [name],
    categoryId,
    accountId: null,
    amountCents,
    amountVaries: id === "utilities",
    amountFrom: null,
    cadence,
    anchor,
    endsOn: null,
    state: "confirmed",
    strength: null,
    dismissedEdits: [],
  }),
);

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
  cadence: monthly(Number(anchor.slice(8))),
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

export const demoSchedule = (): ScheduleEntry[] => structuredClone([...settled, ...EXAMPLES]);
