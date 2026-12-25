import { expect, type Locator, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

// Waits for the figure, then reads textContent: innerText can be empty for a row not painted yet.
const dollars = async (locator: Locator) => {
  await expect(locator).toHaveText(/\d/);
  return Number((await locator.textContent())?.replace(/[^0-9.]/g, ""));
};

const splitTheGymCharge = async (page: Page) => {
  const rows = page.locator(".tx-block").filter({ hasText: "Ironworks Gym" });
  await rows.first().locator("[data-tx-open]").click();
  const drawer = page.locator(".drawer");
  await drawer.getByRole("button", { name: "Split", exact: true }).click();
  await drawer.getByLabel("Line 1 amount").fill("10");
  await drawer.getByRole("button", { name: "Line 2 category" }).click();
  await page.locator(".menu-option", { hasText: "Groceries" }).first().click();
  await drawer.getByRole("button", { name: "Save split" }).click();
  await expect(drawer.locator("[data-split-lines]")).toContainText("Groceries");
  await page.keyboard.press("Escape");
};

test("a split row is found by the category of any of its parts", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await splitTheGymCharge(page);
  const rows = page.locator(".tx-block").filter({ hasText: "Ironworks Gym" });
  for (const query of ["cat=groceries&q=ironworks", "q=groceries"]) {
    await goTo(page, `/spending/transactions?${query}`);
    await expect(rows.first()).toBeVisible();
  }
});

test("a counted month filtered by category adds only the part of a split", async ({ page }) => {
  await openDemo(page, "/spending/transactions?cat=groceries&counted=2026-12");
  const headline = page.locator('.hero-fig:has-text("Spent in") .value');
  const before = await dollars(headline);
  await goTo(page, "/spending/transactions?q=ironworks");
  const price = await dollars(
    page.locator(".tx-block").filter({ hasText: "Ironworks Gym" }).first().locator(".tx-main .num"),
  );
  await splitTheGymCharge(page);
  await goTo(page, "/spending/transactions?cat=groceries&counted=2026-12");
  await expect
    .poll(async () => Math.abs((await dollars(headline)) - before - (price - 10)))
    .toBeLessThanOrEqual(1);
});

test("an amount filter finds a split row by one part", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await splitTheGymCharge(page);
  const rows = page.locator(".tx-block").filter({ hasText: "Ironworks Gym" });
  for (const query of ["min=1000&max=1000", "q=10.00"]) {
    await goTo(page, `/spending/transactions?${query}`);
    await expect(rows.first()).toBeVisible();
  }
});
