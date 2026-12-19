import { expect, type Page, test } from "@playwright/test";
import { demoPlaidItems } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

// A focused control is removed or replaced by a chip: focus must land on a control that remains.

const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "BODY";
    return el.getAttribute("aria-label") ?? el.textContent?.trim() ?? el.tagName;
  });

export const defineReplacedFocusTests = () => {
  test.use({ timezoneId: "UTC" });

  test.describe("transactions filter bar (#508)", () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await openDemo(page, "/spending/transactions?dir=out");
    });

    test("Escape in the name field returns to Save filter", async ({ page }) => {
      await page.getByRole("button", { name: "Save filter" }).click();
      await page.getByLabel("Filter name").press("Escape");
      await expect(page.getByRole("button", { name: "Save filter" })).toBeFocused();
    });

    test("Clear moves focus to the search field", async ({ page }) => {
      const clear = page.getByRole("button", { name: "Clear", exact: true });
      await clear.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("searchbox", { name: "Search" })).toBeFocused();
    });

    test("saving and deleting a saved filter keep focus on a control", async ({ page }) => {
      await page.getByRole("button", { name: "Save filter" }).click();
      await page.getByLabel("Filter name").fill("Spending out");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: "Spending out", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Save filter" })).toBeFocused();
      const del = page.getByRole("button", { name: "Delete filter Spending out" });
      await del.focus();
      await page.keyboard.press("Enter");
      await expect(del).toHaveCount(0);
      expect(await focusedName(page)).not.toBe("BODY");
    });
  });

  test("Revoke hands focus to the Revoked chip (#509)", async ({ page }) => {
    await openDemo(page, "/settings/agents");
    await page.locator(".ag-revoke").first().focus();
    await page.keyboard.press("Enter");
    const chip = page.locator(".ag-row.revoked .ag-acts .chip").first();
    await expect(chip).toBeFocused();
    const outline = await chip.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe("none");
  });

  test("Keep by statement hands focus to the By statement chip (#509)", async ({ page }) => {
    await openLive(page, "/settings/connections", {
      "PATCH /api/accounts/brokerage": (r) => r.fulfill({ json: {} }),
      "GET /api/plaid/items": (r) => r.fulfill({ json: { items: demoPlaidItems() } }),
    });
    const row = page.locator(".brow", {
      has: page.getByText("Example Brokerage", { exact: true }),
    });
    await row.getByRole("button", { name: "Accounts" }).click();
    // The panel is inert until its reveal frame runs, and focus() on an inert button does nothing.
    await expect(row.locator(".reveal")).toHaveAttribute("data-open", "true");
    const first = row.locator(".px-ar").first();
    await first.getByRole("button", { name: "Keep by statement" }).focus();
    await page.keyboard.press("Enter");
    await expect(first.locator(".chip")).toBeFocused();
  });

  test("Recent returns focus to the calendar day (#512)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openDemo(page, "/spending");
    const day = page.locator(".cal-day").nth(7);
    const date = await day.getAttribute("data-date");
    await day.focus();
    await page.keyboard.press("Enter");
    const back = page.getByRole("button", { name: "Recent", exact: true });
    await expect(back).toBeVisible();
    await back.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(`.cal-day[data-date="${date}"]`)).toBeFocused();
  });
};
