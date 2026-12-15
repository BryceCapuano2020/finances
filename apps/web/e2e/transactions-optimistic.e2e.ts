import { expect, type Page, type Route, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const openTransactions = async (page: Page, onPatch: (route: Route) => unknown) => {
  await openLive(page, "/spending/transactions");
  await page.locator(".tx-block .check-btn").first().waitFor();
  await page.route(
    (url) => url.pathname.startsWith("/api/transactions/"),
    (route) => (route.request().method() === "PATCH" ? onPatch(route) : route.fallback()),
  );
};

const firstCheck = (page: Page) => page.locator(".tx-block .check-btn").first();

test("a row shows Reviewed while the write is still pending", async ({ page }) => {
  const held: Route[] = [];
  await openTransactions(page, (route) => held.push(route));
  const before = await firstCheck(page).getAttribute("aria-pressed");
  await firstCheck(page).click();
  await expect(firstCheck(page)).not.toHaveAttribute("aria-pressed", before ?? "");
  await expect.poll(() => held.length).toBe(1);
  await held[0].fulfill({ status: 200, body: "{}" });
});

test("a failed write brings the row back and shows the error", async ({ page }) => {
  await openTransactions(page, (route) => route.fulfill({ status: 500, body: '{"error":"boom"}' }));
  const before = await firstCheck(page).getAttribute("aria-pressed");
  await firstCheck(page).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(firstCheck(page)).toHaveAttribute("aria-pressed", before ?? "");
});
