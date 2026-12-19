import { expect, test } from "@playwright/test";
import { demoSavedFilters } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const DELAY_MS = 2000;
const USABLE_MS = 1200;

const slow =
  (answer: ReturnType<typeof respond>) => async (r: Parameters<ReturnType<typeof respond>>[0]) => {
    await new Promise((done) => setTimeout(done, DELAY_MS));
    await answer(r);
  };

test("a slow saved-filters request does not hold up first paint", async ({ page }) => {
  const started = Date.now();
  await openLive(page, "/spending", {
    "GET /api/saved-filters": slow((r) => r.fulfill({ json: demoSavedFilters() })),
  });
  await page.locator("main h1").waitFor();
  expect(Date.now() - started).toBeLessThan(USABLE_MS);
});

test("late saved filters arrive on Transactions without losing a typed search", async ({
  page,
}) => {
  await openLive(page, "/spending/transactions", {
    "GET /api/saved-filters": slow((r) => r.fulfill({ json: demoSavedFilters() })),
  });
  const search = page.getByRole("searchbox", { name: "Search" });
  await search.fill("coffee");
  const first = demoSavedFilters()[0];
  if (!first) throw new Error("fixture changed");
  await expect(page.getByText(first.name).first()).toBeVisible({ timeout: DELAY_MS + 3000 });
  await expect(search).toHaveValue("coffee");
});

test("a late saved-filters failure leaves the screen as it was", async ({ page }) => {
  await openLive(page, "/spending/transactions", {
    "GET /api/saved-filters": slow(respond(500, { error: "boom" })),
  });
  const search = page.getByRole("searchbox", { name: "Search" });
  await search.fill("coffee");
  await page.waitForTimeout(DELAY_MS + 800);
  await expect(search).toHaveValue("coffee");
  await expect(page.locator("main h1")).toBeVisible();
});
