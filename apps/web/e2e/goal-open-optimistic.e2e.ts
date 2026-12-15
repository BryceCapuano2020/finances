import { expect, type Route, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

test("the goal panel opens with its figures while the history fetch is held", async ({ page }) => {
  const held: Route[] = [];
  await openLive(page, "/plan/goals", {
    "GET /api/changes": (route) => void held.push(route),
  });
  await page.locator("[data-open-goal]").first().waitFor();
  await page.locator("[data-open-goal]").first().click();
  await expect(page.locator(".obj-panel").getByRole("heading", { level: 2 })).toBeVisible();
  await expect(page.locator(".obj-history-hold")).toBeVisible();
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await Promise.all(held.map((route) => route.fulfill({ status: 200, body: '{"batches":[]}' })));
});
