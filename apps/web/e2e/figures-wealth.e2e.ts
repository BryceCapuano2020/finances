import {
  addDays,
  DEMO_TODAY,
  demoInvestments,
  demoNetWorth,
  demoSnapshot,
  formatAxis,
  formatDollars,
  headlineFigures,
  type NetWorthRange,
  netWorthView,
  valueAxis,
  wealthTimeline,
} from "@finances/core";
import { expect, type Locator, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const RANGES: NetWorthRange[] = ["1M", "3M", "6M", "YTD", "1Y", "ALL"];
const snapshot = demoSnapshot();
const viewFor = (range: NetWorthRange) =>
  netWorthView(demoNetWorth(true), snapshot.accounts, DEMO_TODAY, range);

const gridlinesOf = async (chart: Locator) => {
  const plotHeight = Number(await chart.locator("svg").getAttribute("data-plot-h"));
  const lines = await chart.locator("svg line.hchart-grid").evaluateAll((rules) =>
    rules.map((rule) => ({
      label: rule.parentElement?.querySelector("text")?.textContent ?? "",
      y: Number(rule.getAttribute("y1")),
    })),
  );
  return { plotHeight, lines };
};

const expectGridlines = async (chart: Locator, values: number[]) => {
  const axis = valueAxis(values);
  const { plotHeight, lines } = await gridlinesOf(chart);
  const expected = axis.ticks.toReversed();
  expect(lines.map((l) => l.label)).toEqual(expected.map((t) => formatAxis(t)));
  lines.forEach((line, i) => {
    const want = plotHeight - axis.position(expected[i] ?? 0) * plotHeight;
    expect(Math.abs(line.y - want)).toBeLessThan(0.5);
  });
};

test("Wealth shows the core net worth", async ({ page }) => {
  await openDemo(page, "/wealth");
  const core = headlineFigures(snapshot, DEMO_TODAY, addDays(DEMO_TODAY, -365)).netWorthCents;
  const shown = formatDollars(viewFor("1Y").currentCents);
  expect(shown).toBe(formatDollars(core));
  await expect(page.locator('section[aria-label="Net worth"] .stat-line .value')).toHaveText(shown);
});

test("every range shows the core change and gridlines", async ({ page }) => {
  await openDemo(page, "/wealth");
  const section = page.locator('section[aria-label="Net worth"]');
  for (const range of RANGES) {
    await section.getByRole("button", { name: range, exact: true }).click();
    const view = viewFor(range);
    const arrow = view.changeCents >= 0 ? "↑" : "↓";
    await expect(section.locator(".chip [aria-hidden]")).toHaveText(
      `${arrow}${formatDollars(Math.abs(view.changeCents))}`,
    );
    await expect(section.locator(".stat-line .value")).toHaveText(formatDollars(view.currentCents));
    const { axis } = wealthTimeline(demoNetWorth(true), snapshot.accounts, DEMO_TODAY, range);
    const { plotHeight, lines } = await gridlinesOf(section.locator(".hchart"));
    const ticks = axis.ticks.toReversed();
    expect(lines.map((l) => l.label)).toEqual(ticks.map((t) => t.label));
    lines.forEach((line, i) => {
      expect(Math.abs(line.y - (plotHeight - (ticks[i]?.position ?? 0) * plotHeight))).toBeLessThan(
        0.5,
      );
    });
  }
});

test("1Y reads the core change", async ({ page }) => {
  await openDemo(page, "/wealth");
  const section = page.locator('section[aria-label="Net worth"]');
  await expect(section.locator(".chip [aria-hidden]")).toHaveText(
    `↑${formatDollars(viewFor("1Y").changeCents)}`,
  );
});

test("the investment chart gridlines follow the core axis", async ({ page }) => {
  await openDemo(page, "/wealth");
  const section = page.locator('section[aria-label="Investment performance"]');
  await section.scrollIntoViewIfNeeded();
  await expect(section.locator(".hchart-line")).toHaveCount(1);
  const performance = demoInvestments(addDays(DEMO_TODAY, -365), DEMO_TODAY);
  const values = [...performance.series, ...(performance.benchmark?.series ?? [])].map(
    (p) => p.valueCents,
  );
  await expectGridlines(section.locator(".hchart"), values);
});
