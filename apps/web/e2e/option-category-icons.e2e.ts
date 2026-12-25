import { expect, type Page, test } from "@playwright/test";
import { goTo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";
import { demoSnapshot } from "../src/fixtures.ts";

const PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const snapshot = demoSnapshot();
const withLogos = {
  ...snapshot,
  transactions: snapshot.transactions.map((t) => ({ ...t, logoUrl: PIXEL })),
};
const logos = (page: Page) => page.locator(".tx-main .merchant > img.logo");
const icons = (page: Page) => page.locator(".tx-main .merchant > .logo svg");

test("Category icons stands in for merchant logos on Transactions rows", async ({ page }) => {
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": respond(200, withLogos),
    "GET /api/transactions": respond(200, withLogos.transactions),
    "PATCH /api/preferences": respond(200, {}),
  });
  await expect(logos(page).first()).toBeVisible();

  await goTo(page, "/settings/display");
  await page.locator("label.switch", { hasText: "Category icons" }).click();
  await goTo(page, "/spending/transactions");
  await expect(icons(page).first()).toBeVisible();
  const rows = page.locator(".tx-block", { hasNotText: /Uncategorized|Split|Venmo/ });
  await expect(rows.first().locator(".merchant > .logo svg")).toBeVisible();
  await expect(rows.locator(".merchant > img.logo")).toHaveCount(0);
});
