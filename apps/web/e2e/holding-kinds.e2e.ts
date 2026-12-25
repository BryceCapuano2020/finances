import { expect, type Page, test } from "@playwright/test";
import type { Holding, Snapshot } from "../../../packages/core/src/domain.ts";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const openHoldings = async (
  page: Page,
  balanceCents: number,
  rows: Omit<Holding, "accountId">[],
) => {
  const demo = demoSnapshot() as Snapshot;
  const snapshot = {
    ...demo,
    accounts: demo.accounts.map((a) => (a.id === "ira" ? { ...a, balanceCents } : a)),
    holdings: rows.map((h) => ({ ...h, accountId: "ira" })),
  };
  await openLive(page, "/wealth/account/ira", {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    "GET /api/investments/performance": (r) => r.fulfill({ status: 404, json: {} }),
  });
  return page.locator('.route-slot:not(.route-ghost) section[aria-label="Holdings"]');
};

const held = (symbol: string, quantity: number, valueCents: number, cost: number | null) => ({
  symbol,
  quantity,
  valueCents,
  costBasisCents: cost,
});

const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [390, 1440]) {
  test(`a position below zero shows its minus at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const section = await openHoldings(page, 980_000, [
      held("VTI", 40, 1_000_000, 800_000),
      held("VTI Dec 2030 100 Put", -1, -20_000, 30_000),
    ]);
    const short = section.locator('[data-holding="VTI Dec 2030 100 Put"]');
    await expect(short).toContainText("-1 share");
    await expect(short).toContainText("-$200");
    await expect(short.locator("[data-gain]")).toHaveCount(0);
    await expect(short).not.toContainText("Cost");
    expect(await fits(page)).toBeLessThanOrEqual(0);
    await section.screenshot({ path: info.outputPath(`short-${width}.png`) });
  });

  test(`borrowed cash is one cash row below zero at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const section = await openHoldings(page, 700_000, [
      held("VTI", 40, 1_000_000, 800_000),
      held("CUR:USD", -3000, -300_000, -300_000),
    ]);
    const cash = section.locator("[data-row=cash-other]");
    await expect(cash).toContainText("-$3,000");
    await expect(cash.locator("[data-gain]")).toHaveCount(0);
    await expect(section).not.toContainText("CUR:USD");
    expect(await fits(page)).toBeLessThanOrEqual(0);
    await section.screenshot({ path: info.outputPath(`cash-${width}.png`) });
  });

  test(`an unnamed holding with no dollar value shows a dash at ${width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const section = await openHoldings(page, 500_000, [
      { symbol: "Unnamed holding", quantity: 10, valueCents: null, costBasisCents: null },
    ]);
    const row = section.locator('[data-holding="Unnamed holding"]');
    await expect(row).toContainText("10 shares");
    await expect(row).toContainText("-");
    await expect(row).not.toContainText("$");
    expect(await fits(page)).toBeLessThanOrEqual(0);
    await section.screenshot({ path: info.outputPath(`unknown-${width}.png`) });
  });
}
