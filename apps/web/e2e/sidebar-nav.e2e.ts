import { expect, test } from "@playwright/test";
import { goTo, openDemo, ROUTES } from "./helpers.ts";

test.use({ viewport: { width: 1440, height: 900 } });

test("no top tabs on any room", async ({ page }) => {
  for (const route of ROUTES) {
    await openDemo(page, route);
    await expect(page.locator(".roomhead:visible")).toHaveCount(0);
  }
});

test("Transactions sits under Spending in the sidebar", async ({ page }) => {
  await openDemo(page, "/spending");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Transactions" }).click();
  await expect(page).toHaveURL(/#\/spending\/transactions/);
  await expect(nav.getByRole("link", { name: "Transactions" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(nav.getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");
});

test("Budget has no sub-items and Settings opens its pages in the sidebar", async ({ page }) => {
  const nav = page.getByRole("navigation", { name: "Main" });
  await openDemo(page, "/budget");
  await expect(nav.getByRole("link", { name: "Budget" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Goals" })).toHaveCount(0);
  await expect(
    nav.locator(".nav-room").filter({ hasText: "Budget" }).getByRole("link"),
  ).toHaveCount(1);
  await openDemo(page, "/settings/rules");
  for (const label of ["Categories", "Rules", "Connections"])
    await expect(nav.getByRole("link", { name: new RegExp(`^${label}`) })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Goals" })).toHaveCount(0);
});

test("old routes redirect instead of 404", async ({ page }) => {
  await openDemo(page, "/spending");
  for (const [from, to] of [
    ["/accounts", "#/wealth"],
    ["/transactions", "#/spending/transactions"],
    ["/goals", "#/budget"],
    ["/plan/goals", "#/budget"],
  ] as const) {
    await goTo(page, from);
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe(to);
  }
});
