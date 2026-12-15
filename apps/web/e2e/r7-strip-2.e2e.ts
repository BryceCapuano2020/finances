import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const undoButton = (page: Page) => page.locator(".toast").getByRole("button", { name: "Undo" });

test.describe("a week across a month end", () => {
  test("the month holding most of the week shows the spill-over days selected", async ({
    page,
  }) => {
    await openDemo(page, "/spending?p=week:2030-11-25");
    await expect(page.locator('.cal-day[data-date="2030-11-25"]')).toBeVisible();
    const spill = page.locator('.cal-day[data-date="2030-12-01"]');
    await expect(spill).toBeVisible();
    await expect(spill).toHaveAttribute("aria-pressed", "true");
    await expect(spill.locator(".cal-amt")).toHaveText("$2,003");
    await expect(page.locator('.cal-day[aria-pressed="true"]')).toHaveCount(7);
    await expect(page.locator('.cal-day[data-date="2030-12-02"]')).toHaveCount(0);
    const days = await page.locator(".cal-grid > *").count();
    expect(days / 7).toBeLessThanOrEqual(6);
  });
});

test.describe("Transfers group total", () => {
  test("is the signed net in the grey tone", async ({ page }) => {
    await openDemo(page, "/spending?p=day:2030-12-07");
    const group = page.locator(".day-list").getByRole("button", { name: /Transfers/ });
    await expect(group.locator(".num")).toHaveText(["2", "$0"]);
    await expect(group.locator(".num").last()).toHaveClass(/muted/);
  });
});

test.describe("editor over Overview", () => {
  test("a day row opens the drawer and closing returns to the same day", async ({ page }) => {
    await openDemo(page, "/spending?p=day:2030-12-03");
    const heading = await page.locator(".day-list h2").first().innerText();
    await page.locator(".day-list [data-tx-open]").first().click();
    await expect(page.locator(".drawer")).toBeVisible();
    await expect(page).toHaveURL(/#\/spending\?p=day:2030-12-03/);
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(page.locator(".drawer")).toHaveCount(0);
    await expect(page).toHaveURL(/#\/spending\?p=day:2030-12-03/);
    await expect(page.locator(".day-list h2").first()).toHaveText(heading);
  });

  test("Escape closes the drawer and keeps the day", async ({ page }) => {
    await openDemo(page, "/spending?p=day:2030-12-03");
    await page.locator(".day-list [data-tx-open]").first().click();
    await expect(page.locator(".drawer")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer")).toHaveCount(0);
    await expect(page).toHaveURL(/#\/spending\?p=day:2030-12-03/);
  });
});

test.describe("Transactions day header", () => {
  test("names the date for today, like Overview", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const heads = page.locator(".day-head span:first-child");
    await expect(heads.first()).toHaveText(/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d+/);
    await expect(page.locator(".day-head", { hasText: "Today" })).toHaveCount(0);
    await goTo(page, "/spending?p=day:2030-12-09");
    await expect(page.locator(".day-list h2").first()).toHaveText("Mon, Dec 9");
    await goTo(page, "/spending/transactions");
    await expect(page.locator(".day-head", { hasText: "Mon, Dec 9" }).first()).toBeVisible();
  });
});

test.describe("Rules Clean up", () => {
  test("moves focus to a rule row, and Undo returns it to Clean up", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    await page.getByRole("button", { name: "Clean up" }).click();
    await expect(page.locator("[data-rule] .rule-handle").first()).toBeFocused();
    await undoButton(page).click();
    await expect(page.getByRole("button", { name: "Clean up" })).toBeFocused();
  });
});
