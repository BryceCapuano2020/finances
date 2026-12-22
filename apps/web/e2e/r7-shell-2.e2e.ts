import { expect, type Page, test } from "@playwright/test";
import { demoSyncs } from "../src/fixtures.ts";
import { openDemo, openTransactionRows } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const toast = (page: Page) => page.locator(".toast");
const palette = (page: Page) => page.getByRole("dialog", { name: "Search" });
const sheet = (page: Page) => page.getByRole("dialog", { name: "Keyboard shortcuts" });
const go = (page: Page, hash: string) =>
  page.evaluate((h) => {
    window.location.hash = h;
  }, hash);

test.describe("toast", () => {
  test("r shows Reviewed with Undo, survives a route change and z undoes it", async ({ page }) => {
    await openTransactionRows(page);
    await page.keyboard.press("j");
    await page.keyboard.press("r");
    await expect(toast(page)).toContainText(/^Reviewed \S/);
    await go(page, "#/budget");
    await expect(page).toHaveTitle("Budget | Ingot");
    await expect(toast(page)).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(toast(page)).toHaveCount(0);
  });

  test("it lasts about ten seconds and pauses while hovered", async ({ page }) => {
    await page.clock.install();
    await openTransactionRows(page);
    // An installed clock still follows real time. Pause it so only runFor ages the toast.
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);
    await page.keyboard.press("j");
    await page.keyboard.press("r");
    await expect(toast(page)).toHaveCount(1);
    await page.clock.runFor(9000);
    await expect(toast(page)).toHaveCount(1);
    await toast(page).hover();
    await page.clock.runFor(30000);
    await expect(toast(page)).toHaveCount(1);
    await page.mouse.move(5, 5);
    await page.clock.runFor(11000);
    await expect(toast(page)).toHaveCount(0);
  });

  test("a newer toast replaces the older one", async ({ page }) => {
    await openTransactionRows(page);
    await page.keyboard.press("j");
    await page.keyboard.press("r");
    await page.keyboard.press("j");
    await page.keyboard.press("r");
    await expect(toast(page)).toHaveCount(1);
  });
});

test.describe("connections", () => {
  test("a failed Monarch import is never counted or called Failed", async ({ page }) => {
    const syncs = demoSyncs();
    await openLive(page, "/settings/connections", {
      "GET /api/sync-status": respond(200, { ...syncs, monarch: { ...syncs.monarch, ok: false } }),
    });
    const row = page.locator(".conn-row", { has: page.getByText("Monarch", { exact: true }) });
    await expect(row).not.toContainText("Failed");
    await expect(row).toContainText("1 closed");
    await expect(row).toContainText(/[A-Z][a-z]{2} \d{1,2}, \d{4}/);
  });
});

test("the Settings sub-links fit at 1024x600", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await openDemo(page, "/settings/connections");
  const last = nav(page).locator(".nav-pages a").last();
  await expect(last).toBeInViewport({ ratio: 1 });
});

test("Escape from the palette opened over the sheet returns focus to the opener", async ({
  page,
}) => {
  await openDemo(page, "/spending");
  const search = nav(page).getByRole("button", { name: /Search/ });
  await search.focus();
  await page.keyboard.press("?");
  await expect(sheet(page)).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(palette(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);
  await expect(search).toBeFocused();
});

test("a load failure titles the tab Can't load", async ({ page }) => {
  await openLive(page, "/spending", { "GET /api/snapshot": respond(500, { error: "boom" }) });
  await expect(page.getByRole("heading", { name: "Can't load" })).toBeVisible();
  await expect(page).toHaveTitle("Can't load | Ingot");
});

test("the Review sheet lists Undo once", async ({ page }) => {
  await openDemo(page, "/review");
  await page.keyboard.press("?");
  await expect(sheet(page).locator("dt", { hasText: /^Undo while the toast shows$/ })).toHaveCount(
    1,
  );
});
