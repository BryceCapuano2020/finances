import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { moneyMath } from "./moneyMath.ts";

const SRC = join(import.meta.dirname, "..");

const FORMATTERS: Record<string, string> = {
  "lib/moneyInput.ts": "input",
};

const ALLOWLIST: string[] = [
  "charts/MonthBars.tsx",
  "charts/ObjectCharts.tsx",
  "charts/SankeyChart.tsx",
  "components/object/ObjectLayout.tsx",
  "fixturePlaid.ts",
  "fixtures.ts",
  "lib/budget.ts",
  "lib/cashflow.ts",
  "lib/chartScale.ts",
  "lib/connections.ts",
  "lib/countedList.ts",
  "lib/fixedChecklist.ts",
  "lib/format.ts",
  "lib/hero.ts",
  "lib/networth.ts",
  "lib/objectChips.ts",
  "lib/paybacks.ts",
  "lib/planView.ts",
  "lib/recurring.ts",
  "lib/sankeyLayout.ts",
  "lib/sankeyView.ts",
  "lib/spendChart.ts",
  "lib/trend.ts",
  "lib/yearSection.ts",
  "screens/Accounts.tsx",
  "screens/CashFlowScreen.tsx",
  "screens/budget/PlanGroup.tsx",
  "screens/budget/SuggestBudget.tsx",
  "screens/cashflow/CategoryPanel.tsx",
  "screens/categories/merge.ts",
  "screens/dashboard/Breakdown.tsx",
  "screens/dashboard/CalendarSection.tsx",
  "screens/objects/MerchantObject.tsx",
];

const MAX_ALLOWLIST = 33;

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|e2e)\./.test(entry.name) ? [path] : [];
  });

const offenders = () =>
  sources(SRC)
    .map((path) => relative(SRC, path))
    .filter(
      (file) =>
        !(file in FORMATTERS) && !file.startsWith("arch/") && !file.startsWith("telemetry/"),
    )
    .map((file) => ({ file, hits: moneyMath(readFileSync(join(SRC, file), "utf8")) }))
    .filter(({ hits }) => hits.length > 0);

const show = (list: ReturnType<typeof offenders>) =>
  list
    .map(
      ({ file, hits }) =>
        `${file}\n${hits.map((h) => `  ${h.line} [${h.rule}] ${h.text}`).join("\n")}`,
    )
    .join("\n");

describe("figures come from core", () => {
  it("has no money math in files off the allowlist", () => {
    const fresh = offenders().filter(({ file }) => !ALLOWLIST.includes(file));
    expect(
      show(fresh),
      "Move this math into packages/core and show what core returns. Web only lays out and formats.",
    ).toBe("");
  });

  it("drops files from the allowlist once they are clean", () => {
    const dirty = new Set(offenders().map(({ file }) => file));
    const stale = ALLOWLIST.filter((file) => !dirty.has(file));
    expect(stale, "These files no longer have money math. Remove them from ALLOWLIST.").toEqual([]);
  });

  it("only shrinks: growing the list means raising MAX_ALLOWLIST in the same diff", () => {
    expect(ALLOWLIST.length).toBeLessThanOrEqual(MAX_ALLOWLIST);
  });

  it("keeps the allowlist sorted", () => {
    expect(ALLOWLIST).toEqual([...ALLOWLIST].sort());
  });
});
