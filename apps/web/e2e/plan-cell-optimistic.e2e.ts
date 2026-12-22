import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const NEW_PLAN = "1234";

const openPlan = async (page: Page, onPut: (route: Route) => unknown) => {
  const snapshot = demoSnapshot();
  const againstPlan = { ...snapshot.preferences, planCompare: "plan" };
  await openLive(page, "/budget", {
    "GET /api/snapshot": respond(200, { ...snapshot, preferences: againstPlan }),
  });
  await page.locator("main h1").waitFor();
  await page.route(
    (url) => url.pathname.startsWith("/api/budget/"),
    (route) => (route.request().method() === "PUT" ? onPut(route) : route.fallback()),
  );
};

const firstCell = (page: Page) => page.getByRole("button", { name: "Edit plan for Groceries" });

const enterPlan = async (page: Page) => {
  await firstCell(page).click();
  const input = page.getByRole("textbox", { name: /^Plan for/ });
  await input.fill(NEW_PLAN);
  await input.press("Enter");
  await expect(input).toHaveCount(0);
};

test("the plan cell shows the new value while the write is pending", async ({ page }) => {
  const held: Route[] = [];
  await openPlan(page, (route) => held.push(route));
  await enterPlan(page);
  await expect(firstCell(page)).toContainText("1,234");
  await expect.poll(() => held.length).toBe(1);
  await held[0].fulfill({ status: 200, body: "{}" });
  await expect(firstCell(page)).toContainText("1,234");
});

test("a failed plan write brings the old value back and shows the error", async ({ page }) => {
  await openPlan(page, (route) => route.fulfill({ status: 500, body: '{"error":"boom"}' }));
  const before = await firstCell(page).innerText();
  await enterPlan(page);
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(firstCell(page)).toHaveText(before);
});
