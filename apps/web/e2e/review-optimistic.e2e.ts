import { expect, type Page, type Route, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const title = (page: Page) => page.locator(".rv-card h2");

const openReview = async (page: Page, onPatch: (route: Route) => unknown) => {
  await openLive(page, "/review");
  await title(page).waitFor();
  await page.route(
    (url) => url.pathname.startsWith("/api/transactions/"),
    (route) => (route.request().method() === "PATCH" ? onPatch(route) : route.fallback()),
  );
};

test("the next card shows while the write is still pending", async ({ page }) => {
  const held: Route[] = [];
  await openReview(page, (route) => held.push(route));
  const first = await title(page).innerText();
  await page.keyboard.press("e");
  await expect(title(page)).not.toHaveText(first);
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await Promise.all(held.map((route) => route.fulfill({ status: 200, body: "{}" })));
});

test("a failed write brings the card back and shows the error", async ({ page }) => {
  await openReview(page, (route) => route.fulfill({ status: 500, body: '{"error":"boom"}' }));
  const first = await title(page).innerText();
  await page.keyboard.press("e");
  await expect(title(page)).toHaveText(first);
  await expect(page.locator(".rv-foot .rv-undo")).toBeDisabled();
  await expect(page.getByRole("alert")).toBeVisible();
});
