import {
  addDays,
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  formatNet,
  formatSigned,
  headlineFigures,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const MONTH = "month:2030-12-01";
const core = headlineFigures(demoSnapshot(), DEMO_TODAY, addDays(DEMO_TODAY, -365));

const figure = (page: Page, box: string, label: string) =>
  page
    .locator(box)
    .filter({ has: page.locator(".label", { hasText: label }) })
    .locator(".value");

test("Spending shows the core headline figures", async ({ page }) => {
  await openDemo(page, `/spending?p=${MONTH}`);
  const hero = page.locator('section[aria-label="Spending pace"]');
  await expect(hero.locator(".hero-number")).toHaveText(formatNet(core.spentCents));
  const usual = formatDollars(core.usualCents).replace(/[$]/g, "\\$");
  await expect(hero).toContainText(new RegExp(`Avg month\\s*${usual}`));
  await expect(figure(page, ".side-fig", "Projected flexible")).toHaveText(
    formatNet(core.projectedCents ?? 0),
  );
  await expect(figure(page, ".side-fig", "Bills paid")).toContainText(
    `${formatDollars(core.billsPaidCents)} of`,
  );
});

test("Wealth shows the core net worth", async ({ page }) => {
  await openDemo(page, "/wealth");
  await expect(page.locator('section[aria-label="Net worth"] .stat-line .value')).toHaveText(
    formatDollars(core.netWorthCents),
  );
});

test("Cash flow shows the core saved figure", async ({ page }) => {
  await openDemo(page, "/spending");
  await goTo(page, `/spending?view=cashflow&p=${MONTH}`);
  await expect(figure(page, '[aria-label="Cash flow figures"] .tile', "Saved")).toHaveText(
    formatSigned(core.savedCents),
  );
});
