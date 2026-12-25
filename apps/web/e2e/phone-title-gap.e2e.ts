import { expect, type Page, test } from "@playwright/test";
import { DEMO_TODAY } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const gap = async (page: Page) => {
  const tabs = await page.locator(".roomhead .segmented").boundingBox();
  const title = await page.locator("main h1").boundingBox();
  return tabs && title ? title.y - (tabs.y + tabs.height) : null;
};

const openEmpty = (page: Page) =>
  openLive(page, "/spending/transactions", {
    "GET /api/snapshot": respond(200, {
      asOf: DEMO_TODAY,
      accounts: [],
      categories: [],
      transactions: [],
      budget: [],
      recurring: [],
      rules: [],
      holdings: [],
      tags: [],
    }),
    "GET /api/transactions": respond(200, []),
    "GET /api/plaid/items": respond(200, { items: [] }),
  });

for (const width of [390, 375]) {
  test(`the Transactions title starts clear of the tabs above it at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openDemo(page, "/spending/transactions");
    await expect.poll(() => gap(page)).toBeGreaterThanOrEqual(8);
  });
}

for (const width of [320, 390, 640]) {
  test(`the empty Transactions page keeps its title close to the tabs at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await openEmpty(page);
    await expect(page.locator("main .empty")).toBeVisible();
    await expect.poll(() => gap(page)).toBe(12);
  });
}
