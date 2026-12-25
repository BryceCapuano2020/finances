import {
  addMonths,
  breakdownView,
  historyLimits,
  historyStart,
  needsHistory,
  type PeriodKind,
  periodOf,
  periodParam,
  type Snapshot,
  type Transaction,
  windowed,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { cashFlow } from "./cash-flow.ts";
import { overview } from "./overview/index.ts";

const TODAY = "2030-12-20";
const FIRST_DAY = "2027-02-17";

const category = (id: string, over: object = {}) => ({
  id,
  name: id,
  group: "Living",
  kind: "expense" as const,
  variability: "flexible" as const,
  ...over,
});

const categories = [
  category("food"),
  category("car"),
  category("rent", { variability: "fixed" }),
  category("pay", { kind: "income", variability: null }),
  category("moves", { kind: "transfer", variability: null }),
];

const row = (date: string, cents: number, categoryId: string, over: Partial<Transaction> = {}) => ({
  id: `${categoryId}-${date}-${cents}-${over.accountId ?? "a1"}`,
  accountId: "a1",
  date,
  amountCents: cents,
  merchant: `${categoryId} shop`,
  rawMerchant: `${categoryId} shop`,
  categoryId,
  pending: false,
  notes: null,
  ...over,
});

const months = Array.from({ length: 47 }, (_, i) => addMonths("2027-02", i));

const rows = months.flatMap((m, i) => [
  row(`${m}-17`, -4_000 - i * 137, "food"),
  row(`${m}-03`, 300_000 + i * 100, "pay"),
  row(`${m}-12`, -1_000 - ((i * i * 7_919) % 90_000), "food"),
  row(`${m}-21`, -500 - ((i * i * 3_571) % 60_000), "car"),
  row(`${m}-28`, -100_000, "rent"),
  row(`${m}-24`, -25_000, "moves"),
  row(`${m}-25`, 25_000, "moves", { accountId: "a2" }),
  ...(i % 5 === 0 ? [row(`${m}-19`, 1_500, "food")] : []),
]);

const full = {
  asOf: TODAY,
  accounts: [],
  categories,
  transactions: rows.filter((t) => t.date >= FIRST_DAY && t.date <= TODAY),
  budget: [
    { month: "2027-06", categoryId: "food", plannedCents: 50_000, rollover: false },
    { month: "2028-03", categoryId: "food", plannedCents: 45_000, rollover: true },
  ],
  recurring: [],
  rules: [],
  holdings: [],
  schedule: [],
} as unknown as Snapshot;

const loaded = windowed(full, historyStart(TODAY));
const first = historyLimits(loaded, TODAY).first;

const screen = (kind: PeriodKind, date: string) => {
  const long = needsHistory(loaded, periodOf(kind, date), TODAY);
  return {
    snapshot: long ? windowed(full, first) : loaded,
    historyFrom: long ? first : historyStart(TODAY),
  };
};

const drawn = (snapshot: Snapshot, historyFrom: string, kind: PeriodKind, date: string) => {
  const period = periodOf(kind, date);
  const p = periodParam(period);
  const context = { snapshot, today: TODAY };
  return [
    ...["usual", "previous", "lastYear"].map((cmp) => overview(context, { p, cmp, historyFrom })),
    overview(context, { p, historyFrom, day: period.start }),
    cashFlow(context, { p, historyFrom, compare: true, all: true }),
    cashFlow(context, { p, historyFrom, selected: "category:food" }),
    breakdownView(snapshot, period.start, period.end),
  ];
};

describe("a period older than the loaded rows", () => {
  it("steps back to the first month with data", () => {
    expect(first).toBe("2027-02-01");
  });

  it.each([
    ["month", "2027-02-01"],
    ["month", "2027-03-01"],
    ["month", "2027-08-01"],
    ["month", "2028-03-01"],
    ["month", "2029-01-01"],
    ["month", "2029-11-01"],
    ["month", historyStart(TODAY)],
    ["year", "2027-01-01"],
    ["year", "2028-01-01"],
    ["year", "2029-01-01"],
    ["week", "2027-02-15"],
    ["week", "2028-06-14"],
    ["week", "2029-12-03"],
    ["week", "2029-12-24"],
    ["day", "2029-12-15"],
    ["day", "2027-02-17"],
    ["day", "2028-07-12"],
    ["day", "2030-02-13"],
    ["week", "2030-03-06"],
    ["month", "2030-05-01"],
  ] as const)("draws the %s of %s as the full history does", (kind, date) => {
    const shown = screen(kind, date);
    expect(drawn(shown.snapshot, shown.historyFrom, kind, date)).toEqual(
      drawn(full, "2027-02-01", kind, date),
    );
  });

  it.each([
    ["month", "2027-03-01"],
    ["year", "2028-01-01"],
    ["week", "2028-06-14"],
  ] as const)("would draw the %s of %s wrongly from the loaded rows", (kind, date) => {
    expect(drawn(loaded, historyStart(TODAY), kind, date)).not.toEqual(
      drawn(full, "2027-02-01", kind, date),
    );
  });

  it.each([
    ["month", TODAY],
    ["week", TODAY],
    ["day", TODAY],
    ["year", TODAY],
    ["month", "2030-11-01"],
    ["month", "2031-01-01"],
  ] as const)("reads nothing more for the %s of %s", (kind, date) => {
    expect(needsHistory(loaded, periodOf(kind, date), TODAY)).toBe(false);
  });
});

describe("a year card for the year before this one", () => {
  const today = "2030-03-20";
  const rowsThen = { ...full, asOf: today, transactions: rows.filter((t) => t.date <= today) };
  const cut = windowed(rowsThen as Snapshot, historyStart(today));
  const card = (snapshot: Snapshot, historyFrom: string, p: string) =>
    (overview({ snapshot, today }, { p, historyFrom }) as { year: unknown }).year;

  it.each([
    ["month", "2029-11-01"],
    ["month", "2029-12-01"],
    ["week", "2029-12-05"],
    ["day", "2029-11-15"],
    ["year", "2029-01-01"],
  ] as const)("adds only flexible spending for the %s of %s", (kind, date) => {
    const period = periodOf(kind, date);
    const long = needsHistory(cut, period, today);
    const shown = long ? windowed(rowsThen as Snapshot, "2027-02-01") : cut;
    const p = periodParam(period);
    expect(card(shown, long ? "2027-02-01" : historyStart(today), p)).toEqual(
      card(rowsThen as Snapshot, "2027-02-01", p),
    );
  });
});

describe("a year with no average", () => {
  it("places no average line", () => {
    const { year } = overview(
      { snapshot: full, today: TODAY },
      {
        p: periodParam(periodOf("month", "2027-02-01")),
        historyFrom: "2027-02-01",
      },
    ) as { year: { avgAt: number | null; figures: { label: string }[] } };
    expect(year.figures.map((f) => f.label)).toEqual(["Flexible spent"]);
    expect(year.avgAt).toBeNull();
  });
});
