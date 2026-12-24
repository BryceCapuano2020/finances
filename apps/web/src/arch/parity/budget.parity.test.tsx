import { historyStart } from "@finances/core";
import { views } from "@finances/views";
import type { BillStatusKey, BudgetBillRow } from "@finances/views/bill-card";
import type { BudgetScreenView } from "@finances/views/budget";
import type { BudgetRow } from "@finances/views/budget-rows";
import { presentAccounts } from "@finances/views/present-accounts";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import { type BudgetHousehold, budgetHouseholds } from "./budget.households.ts";
import { attributes, element, section, tokens } from "./html.ts";

let params = new Map<string, string>();
let Budget: typeof import("../../screens/Budget.tsx").Budget;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;

const OpenUnused = ({ count, children }: { count: number; children: unknown }) =>
  count ? <div id="unused">{children as never}</div> : null;

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("../../router.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../router.ts")>()),
    useParam: (key: string) => params.get(key) ?? null,
  }));
  vi.doMock("../../screens/budget/Unused.tsx", () => ({ Unused: OpenUnused }));
  ({ Budget } = await import("../../screens/Budget.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
});

afterAll(() => {
  setShowCents(false);
  vi.doUnmock("../../router.ts");
  vi.doUnmock("../../screens/budget/Unused.tsx");
  vi.resetModules();
});

const web = (house: BudgetHousehold): string => {
  params = new Map([["p", `month:${house.wantedMonth}-01`]]);
  setShowCents(house.snapshot.preferences?.showCents === true);
  const data = {
    snapshot: presentAccounts(house.snapshot),
    allAccounts: house.snapshot.accounts,
    today: house.today,
    historyFrom: historyStart(house.today),
    editSnapshot: async () => {},
  } as unknown as Data;
  return renderToString(
    <DataContext.Provider value={data}>
      <Budget />
    </DataContext.Provider>,
  );
};

const shared = (house: BudgetHousehold): BudgetScreenView =>
  views.budget?.(
    { snapshot: house.snapshot, today: house.today },
    { month: house.shownMonth },
  ) as BudgetScreenView;

const present = (...list: unknown[]): string[] =>
  list.filter((t) => t !== null && t !== undefined && t !== "").map(String);

const chipTokens = (chip: BudgetRow["chip"], versus: string) =>
  chip
    ? [`${chip.arrow === "down" ? "Down" : "Up"} ${chip.amount} versus ${versus}`, chip.amount]
    : [];

const cellText = (cell: BudgetRow["cell"]) => (cell ? (cell.text ?? "Set") : null);

const rowTokens = (r: BudgetRow) =>
  present(
    r.name,
    r.spent.text,
    r.average?.value,
    ...chipTokens(r.chip, "avg month by today"),
    cellText(r.cell),
    r.rollover,
    r.over,
    r.left?.value,
  );

const STATUS: Record<BillStatusKey, string> = { paid: "Paid", late: "Late", unpaid: "Unpaid" };

const billTokens = (r: BudgetBillRow) =>
  present(r.name, r.due, r.spent, r.amount, cellText(r.cell), r.status ? STATUS[r.status] : null);

const bodyRows = (table: string): string[][] =>
  table
    .split("<tr")
    .slice(2)
    .map((row) => tokens(`<tr${row}`).filter((t) => !/^, (fixed|flexible|non-monthly)$/.test(t)));

const tables = (html: string, label: string) =>
  bodyRows(element(html, new RegExp(`<table class="plan-table[^"]*" aria-label="${label}"`)));

const seen: Record<string, number> = {};
const count = (key: string, n: number) => {
  seen[key] = (seen[key] ?? 0) + n;
};

const tally = (v: BudgetScreenView) => {
  count("flexible", v.flexible?.rows.length ?? 0);
  count("bills", v.bills?.rows.length ?? 0);
  count("cells", v.bills?.rows.filter((r) => r.cell).length ?? 0);
  count("nonMonthly", v.nonMonthly?.rows.length ?? 0);
  count("unplanned", v.unplanned?.rows.length ?? 0);
  count("unused", v.unused?.rows.length ?? 0);
  count("over", v.flexible?.rows.filter((r) => r.over).length ?? 0);
  count("chips", v.flexible?.rows.filter((r) => r.chip).length ?? 0);
  count("funds", v.funds.rows.length);
  count("off", v.turnedOff.length);
  count("suggest", v.suggest ? 1 : 0);
  count("closed", v.closed ? 1 : 0);
};

const check = (house: BudgetHousehold) => {
  const html = web(house);
  const v = shared(house);
  tally(v);
  const [body = "", unused = ""] = html.split('<div id="unused">');

  expect(tokens(element(html, /<h1/))).toEqual([v.label]);
  expect(tokens(section(html, "Budget pace"))).toEqual(
    v.tiles.flatMap((t) => [
      t.label,
      t.value,
      ...chipTokens(t.chip, v.closed ? "avg month" : "avg month by today"),
    ]),
  );
  expect(tokens(element(html, /<p class="callout split"/))).toEqual(
    v.third ? [v.third.label, v.third.value] : [],
  );
  expect(html.includes("Suggest a budget")).toBe(v.suggest !== null);

  for (const group of [v.flexible, v.nonMonthly, v.unplanned]) {
    if (!group) continue;
    expect(tables(body, group.title)).toEqual(group.rows.map(rowTokens));
    if (group.aside) expect(tokens(section(body, group.title))).toContain(group.aside);
  }
  for (const [group, label] of [
    [v.flexible, "Flexible"],
    [v.unplanned, "Unplanned"],
  ] as const)
    if (!group) expect(tables(body, label)).toEqual([]);

  expect(tables(body, "Bills")).toEqual(v.bills?.rows.map(billTokens) ?? []);
  if (v.bills) expect(tokens(section(body, "Bills"))).toContain(v.bills.paid);
  expect(attributes(body, "data-open-bill")).toEqual(
    v.bills?.rows.filter((r) => r.opens === "bill").map((r) => r.opensId) ?? [],
  );

  expect(tables(unused, "Unused")).toEqual(v.unused?.rows.map(rowTokens) ?? []);
  expect(tokens(section(html, "Turned off")).slice(1)).toEqual(v.turnedOff.map((c) => c.name));

  const funds = section(html, "Sinking funds");
  expect(bodyRows(element(funds, /<table/)).map((r) => [r[0], r.at(-3), r.at(-2)])).toEqual(
    v.funds.rows.map((f) => [f.name, f.saved, f.monthly]),
  );
  for (const fund of v.funds.rows) expect(attributes(funds, "value")).toContain(fund.target.text);
};

describe("budget reads the same on web and in the shared view", { timeout: 120_000 }, () => {
  const all = budgetHouseholds();

  it("matches for demo data", () => {
    const [demo] = all as [BudgetHousehold];
    for (const planCompare of ["avg", "plan"] as const)
      for (const shownMonth of [demo.month, "2026-11", "2027-01"])
        check({
          ...demo,
          wantedMonth: shownMonth,
          shownMonth,
          snapshot: { ...demo.snapshot, preferences: { planCompare } as never },
        });
  });

  it("matches for 200 generated households", () => {
    for (const house of all.slice(1)) check(house);
    for (const [key, n] of Object.entries(seen)) expect(n, key).toBeGreaterThan(5);
  }, 240_000);
});
