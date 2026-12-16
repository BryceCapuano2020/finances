import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

test("a palette recategorize updates the live Transactions list at once", async ({ page }) => {
  const snap = demoSnapshot();
  const restaurants = snap.categories.find((c) => c.name === "Restaurants");
  const moved = new Set(
    snap.transactions.filter((t) => t.merchant === "Corner Market").map((t) => t.id),
  );
  let released = false;
  let patched = false;
  const rows = () =>
    snap.transactions.map((t) =>
      patched && moved.has(t.id) ? { ...t, categoryId: restaurants?.id } : t,
    );
  await openLive(page, "/spending/transactions", {
    "GET /api/transactions": (r) => r.fulfill({ json: rows() }),
    "PATCH /api/transactions": async (r) => {
      await expect.poll(() => released).toBe(true);
      patched = true;
      await respond(200, { changeId: "c-9", skipped: [] })(r);
    },
  });
  const market = page.locator("[data-tx-id]", { hasText: "Corner Market" });
  await expect(market.first()).toBeVisible();
  await expect(market.first()).not.toContainText("Restaurants");
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill("recategorize corner market to restaurants");
  await input.press("Enter");
  await expect(market.first()).toContainText("Restaurants");
  released = true;
  await expect(page.getByText("Moved Corner Market to Restaurants")).toBeVisible();
  await expect(market.first()).toContainText("Restaurants");
});
