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

test("Plan and Settings open their pages in the sidebar", async ({ page }) => {
  const nav = page.getByRole("navigation", { name: "Main" });
  await openDemo(page, "/plan");
  for (const label of ["Budget", "Goals", "Cash flow"])
    await expect(nav.getByRole("link", { name: label })).toBeVisible();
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
    ["/goals", "#/plan/goals"],
  ] as const) {
    await goTo(page, from);
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe(to);
  }
});
