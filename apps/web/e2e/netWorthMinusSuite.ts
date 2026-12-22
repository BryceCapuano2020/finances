import { expect, type Page, test } from "@playwright/test";
import { demoNetWorth, demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

// A $640,000 mortgage with no home account puts the demo's net worth below zero.
const MORTGAGE_CENTS = 64_000_000;

const openUnderwater = async (page: Page, route: string) => {
  const snapshot = demoSnapshot();
  snapshot.accounts.push({
    id: "mortgage",
    source: "plaid",
    externalId: "mortgage",
    name: "Mortgage",
    institution: "Pinecrest Mortgage",
    type: "loan",
    subtype: "mortgage",
    balanceCents: -MORTGAGE_CENTS,
    updatedAt: `${snapshot.asOf}T08:00:00Z`,
  });
  const netWorth = demoNetWorth().map((p) => ({
    ...p,
    liabilitiesCents: p.liabilitiesCents - MORTGAGE_CENTS,
  }));
  await openLive(page, route, {
    "GET /api/snapshot": respond(200, snapshot),
    "GET /api/net-worth": respond(200, netWorth),
  });
  await page.locator("main h1").first().waitFor();
};

export const defineNetWorthMinusTests = () => {
  for (const width of [1440, 390]) {
    test(`Wealth keeps the minus on the figure, tag, axis and table at ${width}`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await openUnderwater(page, "/wealth");
      await expect(page.locator(".networth-head .value")).toHaveText("-$472,215");
      const chart = page.locator(".wealth-chart");
      await expect(chart.locator("svg text", { hasText: "-$472,215" })).toBeVisible();
      await expect(chart.locator("svg text", { hasText: /^-\$\d+K$/ }).first()).toBeVisible();
      await page.screenshot({ path: info.outputPath(`wealth-${width}.png`) });
      await page.getByRole("button", { name: "Table" }).click();
      await expect(page.locator(".wealth-table tbody tr").first()).toContainText("-$472,215");
    });

    test(`Overview shows no net worth without its minus at ${width}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await openUnderwater(page, "/spending");
      await expect(page.locator("main")).not.toContainText(/(^|[^-])\$472,215/);
      await page.screenshot({ path: info.outputPath(`overview-${width}.png`) });
    });
  }
};
