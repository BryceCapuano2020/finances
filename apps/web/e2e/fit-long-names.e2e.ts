import { expect, type Page, test } from "@playwright/test";
import { demoConnections } from "../src/fixtureConnections.ts";
import { demoSnapshot, demoSyncs } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC", hasTouch: true });

const LONG_NAME = "Mountain View Veterinary Hospital and Emergency Animal Clinic";

const noSideScroll = async (page: Page, width: number) => {
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(sw).toBeLessThanOrEqual(width);
};

test("a long merchant name keeps the Review card inside 390", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const snapshot = demoSnapshot();
  snapshot.transactions = snapshot.transactions.map((t) => ({ ...t, merchant: LONG_NAME }));
  await openLive(page, "/review", {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
  });
  await expect(page.locator(".rv-card h2").first()).toBeVisible();
  await noSideScroll(page, 390);
  const right = await page
    .locator(".rv-card")
    .evaluate((el) => Math.round(el.getBoundingClientRect().right));
  expect(right).toBeLessThanOrEqual(390);
});

test("a long unbroken agent name stays inside Settings > Agents at 320", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const agents = demoConnections();
  agents[0].client_name = `${"Agent".repeat(14)} Zurich`;
  await openLive(page, "/settings/agents", {
    "GET /api/connections": (r) => r.fulfill({ json: agents }),
  });
  await page.locator(".ag-row").first().waitFor();
  await noSideScroll(page, 320);
  const right = await page
    .locator(".ag-row")
    .first()
    .evaluate((el) => Math.round(el.getBoundingClientRect().right));
  expect(right).toBeLessThanOrEqual(320);
});

test("a long unbroken sync error stays inside Connections details at 390", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const url = `https://example.invalid/api/v1/${"a".repeat(90)}`;
  await openLive(page, "/settings/connections", {
    "GET /api/sync-status": respond(200, {
      ...demoSyncs(),
      monarch: {
        source: "monarch",
        ok: false,
        error: `Request failed: ${url}`,
        startedAt: "2026-12-10T07:00:00Z",
        finishedAt: "2026-12-10T07:00:00Z",
        counts: {},
      },
    }),
  });
  await page.locator("main h1").first().waitFor();
  await page.getByRole("button", { name: "Details" }).last().click();
  await expect(page.locator(".conn-detail").last()).toContainText("Request failed");
  await noSideScroll(page, 390);
});

test("the save-filter name form fits 320", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openDemo(page, "/spending/transactions");
  await page.getByRole("button", { name: "To review", exact: true }).click();
  await page.getByRole("button", { name: "Save filter", exact: true }).click();
  const save = page.getByRole("button", { name: "Save", exact: true });
  await expect(save).toBeVisible();
  const box = await save.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  await noSideScroll(page, 320);
});
