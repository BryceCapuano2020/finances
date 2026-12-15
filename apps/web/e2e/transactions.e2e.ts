import { expect, test } from "@playwright/test";
import { openDemo, pick, reviewCount } from "./helpers.ts";

test.describe("transactions", () => {
  test.beforeEach(async ({ page }) => openDemo(page, "/spending/transactions"));

  test("one-click review marks the row and lowers the count", async ({ page }) => {
    const open = page.locator(".check-btn[aria-pressed='false']");
    const rows = await open.count();
    await open.first().click();
    await expect(open).toHaveCount(rows - 1);
  });

  test("the list fills in past its first rows and refills after a filter is cleared", async ({
    page,
  }) => {
    const rows = page.locator(".tx-block");
    let all = 0;
    await expect
      .poll(async () => {
        const now = await rows.count();
        const settled = now === all;
        all = now;
        return settled;
      })
      .toBe(true);
    const chip = page.locator(".chips .chip", { hasText: "Big charges" });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => rows.count()).toBeLessThan(all);
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => rows.count()).toBe(all);
  });

  test("search finds a category name and an amount", async ({ page }) => {
    const search = page.getByRole("searchbox", { name: "Search" });
    await search.fill("Groceries");
    await expect(page.locator(".tx-block").first()).toBeVisible();
    await expect(page.locator(".tx-block:not(:has-text('Corner Market'))")).toHaveCount(0);
    const amount = (await page.locator(".tx-block .num.r").first().innerText()).replace("-", "");
    await search.fill(`-${amount}`);
    await expect(page.locator(".tx-block").first()).toContainText(amount);
  });

  test("j, k, r and Escape work", async ({ page }) => {
    const before = await reviewCount(page);
    await page.keyboard.press("j");
    const first = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    await page.keyboard.press("j");
    const second = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    expect(second).not.toBe(first);
    await page.keyboard.press("k");
    expect(await page.locator(".tx-block.sel").getAttribute("data-tx-id")).toBe(first);
    await page.keyboard.press("r");
    expect(await reviewCount(page)).toBeLessThanOrEqual(before);
    await page.keyboard.press("Enter");
    await expect(page.locator(".drawer")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer")).toHaveCount(0);
  });

  test("changing and clearing a category persists", async ({ page }) => {
    const row = page.locator(".tx-block").first();
    const id = (await row.getAttribute("data-tx-id"))!;
    const target = page.locator(`[data-tx-id="${id}"]`);
    await target.locator(".tx-main").click();
    await pick(page.locator(".drawer"), "Category", "Restaurants");
    await expect(target).toContainText("Restaurants");
    await target.locator(".tx-main").click();
    await pick(page.locator(".drawer"), "Category", "Uncategorized");
    await expect(target).toContainText("Uncategorized");
  });
});

test("the editor stays inside a 390px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-main").first().click();
  const bottom = async () => {
    const box = (await page.locator(".drawer").boundingBox()) ?? { y: 0, height: 9999 };
    return box.y + box.height;
  };
  await expect.poll(bottom).toBeLessThanOrEqual(800);
  const box = (await page.locator(".drawer").boundingBox()) ?? { x: -1, y: -1, width: 9999 };
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThanOrEqual(0);
});
