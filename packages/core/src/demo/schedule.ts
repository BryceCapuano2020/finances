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

export const demoSchedule = (): ScheduleEntry[] =>
  ROWS.map(([id, name, categoryId, amountCents, anchor, cadence]) => ({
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
  }));
