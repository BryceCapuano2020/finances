import { expect, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo, pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const serveSnapshot = (edit: (s: ReturnType<typeof demoSnapshot>) => void) => {
  const snapshot = demoSnapshot();
  edit(snapshot);
  const body = (r: Route, value: unknown) =>
    r.fulfill({ contentType: "application/json", body: JSON.stringify(value) });
  return {
    "GET /api/snapshot": (r: Route) => body(r, snapshot),
    "GET /api/transactions": (r: Route) => body(r, snapshot.transactions),
  };
};

test("an unknown category link shows a not-found state with a way back", async ({ page }) => {
  await openLive(page, "/spending/category/bogus");
  await expect(page.getByRole("heading", { name: "Category not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Spending" }).click();
  await expect(page).toHaveURL(/#\/spending(\?|$)/);
});

test("a merged category link redirects to the category it merged into", async ({ page }) => {
  await openDemo(page, "/settings/categories");
  await page.getByRole("button", { name: "Restaurants", exact: true }).click();
  await pick(page.locator(".drawer"), "Merge into", "Groceries");
  await page.locator(".drawer").getByRole("button", { name: "Merge", exact: true }).click();
  await goTo(page, "/spending/category/restaurants");
  await expect(page.getByRole("heading", { name: "Groceries", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/#\/spending\/category\/groceries/);
});

test("the palette lists a pending charge and its posted twin once", async ({ page }) => {
  const overrides = serveSnapshot((s) => {
    const base = s.transactions[0];
    if (!base) throw new Error("no fixture row");
    const twin = { ...base, merchant: "Zephyr Diner", amountCents: -475, date: "2026-12-02" };
    s.transactions.push(
      { ...twin, id: "t-zephyr-pending", pending: true },
      { ...twin, id: "t-zephyr-posted", pending: false },
    );
  });
  await openLive(page, "/spending", overrides);
  await page.locator("main h1").waitFor();
  await page.keyboard.press("Meta+k");
  await page.keyboard.type("zephyr");
  await expect(page.locator(".palette-list .menu-option", { hasText: /Dec 2 / })).toHaveCount(1);
});

test("with Show cents on, the Paid back chip and split lines show cents", async ({ page }) => {
  const overrides = serveSnapshot((s) => {
    s.preferences = { ...s.preferences, showCents: true } as typeof s.preferences;
    s.transactions = s.transactions.map((t) =>
      t.merchant === "Ironworks Gym"
        ? {
            ...t,
            splits: [
              { categoryId: t.categoryId, amountCents: 3_000 },
              { categoryId: t.categoryId, amountCents: t.amountCents - 3_000 },
            ],
          }
        : t,
    );
  });
  await openLive(page, "/review", overrides);
  const card = page.locator(".rv-card").first();
  for (let i = 0; i < 40 && !(await card.locator("h2").innerText()).includes("Gear Depot"); i++)
    await page.keyboard.press("j");
  await expect(page.locator(".rv-card .chip", { hasText: "Paid back $45.00" })).toBeVisible();
  await page.evaluate(() => {
    window.location.hash = "#/spending/transactions";
  });
  await page
    .locator(".tx-block", { hasText: "Ironworks Gym" })
    .first()
    .locator("[data-tx-open]")
    .click();
  await expect(page.locator(".drawer [data-split-lines]")).toContainText("$30.00");
});

for (const width of [1440, 390]) {
  test(`an unknown category in the panel sits in the drawer at the top at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openLive(page, "/spending/transactions?categoryPage=bogus");
    const panel = page.getByRole("complementary", { name: "Category not found" });
    await expect(panel.getByRole("heading", { name: "Category not found" })).toBeInViewport();
    await expect(panel.getByRole("button", { name: "Close" })).toBeInViewport();
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(page).not.toHaveURL(/categoryPage/);
  });
}
