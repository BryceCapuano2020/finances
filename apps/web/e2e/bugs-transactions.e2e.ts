import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const route = "/spending/transactions";

const intersects = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const box = async (page: Page, selector: string) => {
  const found = await page.locator(selector).first().boundingBox();
  if (!found) throw new Error(`no box for ${selector}`);
  return found;
};

test.describe("transactions bug round", () => {
  test("Escape after clicking outside the card closes only the editor", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").nth(2).click();
    await expect(page.locator(".drawer")).toBeVisible();
    await page.locator("main h1").click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer")).toHaveCount(0);
    await page.waitForTimeout(200);
    expect(page.url()).toContain("#/spending/transactions");
    await expect(page.locator("main h1")).toHaveText("Transactions");
  });

  for (const width of [1440, 1024]) {
    test(`the card never covers the opened row at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openDemo(page, route);
      for (const index of [1, 4]) {
        await page.locator(".tx-main").nth(index).click();
        await expect(page.locator(".drawer")).toBeVisible();
        const row = await box(page, ".tx-block.sel");
        const card = await box(page, ".drawer");
        expect(intersects(row, card)).toBe(false);
        expect(row.y).toBeGreaterThanOrEqual(0);
        expect(row.y + row.height).toBeLessThanOrEqual(800);
        await page.keyboard.press("Escape");
      }
    });
  }

  test("the whole highlighted row is the click target", async ({ page }) => {
    await openDemo(page, route);
    const row = await box(page, ".tx-block");
    const main = await box(page, ".tx-block .tx-main");
    expect(main.height).toBeGreaterThanOrEqual(row.height - 1);
    await page.mouse.click(main.x + 40, row.y + 3);
    await expect(page.locator(".drawer")).toBeVisible();
  });

  test("clicking another row at 1024 opens that row", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await openDemo(page, route);
    await page.locator(".tx-block").nth(0).locator(".tx-main").click();
    const second = page.locator(".tx-block").nth(1);
    const id = await second.getAttribute("data-tx-id");
    await second.locator(".tx-main").click({ position: { x: 30, y: 20 } });
    await expect(page.locator(".tx-block.sel")).toHaveAttribute("data-tx-id", id ?? "");
    await expect(page.locator(".drawer")).toBeVisible();
  });

  test("opening a row at 1024 does not scroll the page when the drawer fits", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 1400 });
    await openDemo(page, route);
    const before = await page.evaluate(() => window.scrollY);
    await page
      .locator(".tx-block")
      .nth(2)
      .locator(".tx-main")
      .click({ position: { x: 30, y: 20 } });
    await expect(page.locator(".drawer")).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
  });

  test("opening a row in the middle of the viewport at 1440x900 does not scroll the page", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDemo(page, route);
    const rows = page.locator(".tx-block");
    const count = await rows.count();
    for (let i = 3; i < Math.min(count, 12); i++) {
      await page.evaluate(() => window.scrollTo(0, 0));
      const row = rows.nth(i);
      await row.scrollIntoViewIfNeeded();
      const top = (await row.boundingBox())?.y ?? 0;
      await page.evaluate((y) => window.scrollBy(0, y - 450), top);
      const before = await page.evaluate(() => window.scrollY);
      await row.locator(".tx-main").click({ position: { x: 30, y: 20 } });
      await expect(page.locator(".drawer")).toBeVisible();
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => window.scrollY)).toBe(before);
      await page.keyboard.press("Escape");
      await expect(page.locator(".drawer")).toHaveCount(0);
    }
  });

  test("the drawer merchant link shows an arrow and underline on hover and focus", async ({
    page,
  }) => {
    await openDemo(page, route);
    const rows = page.locator(".tx-block");
    for (let i = 0; i < 12; i++) {
      await rows
        .nth(i)
        .locator(".tx-main")
        .click({ position: { x: 30, y: 20 } });
      if ((await page.locator("[data-open-merchant]").count()) > 0) break;
    }
    const link = page.locator("[data-open-merchant]");
    const arrow = link.locator(".obj-link-arrow");
    await expect(arrow).toHaveCSS("opacity", "0");
    await expect(link).toHaveCSS("text-decoration-line", "none");
    await link.hover();
    await expect(arrow).toHaveCSS("opacity", "1");
    await expect(link).toHaveCSS("text-decoration-line", "underline");
    await page.mouse.move(0, 0);
    await link.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(arrow).toHaveCSS("opacity", "1");
  });

  test("typing the first search letter does not move the list", async ({ page }) => {
    await openDemo(page, route);
    const top = (await box(page, ".tx-block")).y;
    await page.getByRole("searchbox", { name: "Search" }).fill("a");
    await expect(page.getByRole("button", { name: "Clear" })).toBeVisible();
    expect((await box(page, ".tx-block")).y).toBe(top);
  });

  test("typing the first search letter does not move the list with no saved filters", async ({
    page,
  }) => {
    await openLive(page, route, { "GET /api/saved-filters": (r) => r.fulfill({ json: [] }) });
    await expect(page.locator(".tx-block").first()).toBeVisible();
    const top = (await box(page, ".tx-block")).y;
    await page.getByRole("searchbox", { name: "Search" }).fill("a");
    await expect(page.getByRole("button", { name: "Clear" })).toBeVisible();
    expect((await box(page, ".tx-block")).y).toBe(top);
  });

  test("Undo of a category change offers no rule", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").nth(3).click();
    await pick(page.locator(".drawer"), "Category", "Groceries");
    await expect(page.locator(".rule-offer")).toBeVisible();
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(".rule-offer")).toHaveCount(0);
  });

  test("Enter acts on the row the cursor moved to", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").first().click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("j");
    await page.keyboard.press("j");
    const id = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    await page.keyboard.press("Enter");
    await expect(page.locator(".drawer")).toBeVisible();
    await expect(page.locator(".tx-block.sel")).toHaveAttribute("data-tx-id", id ?? "");
    await expect(page).toHaveURL(new RegExp(`tx=${id}`));
  });

  test("arrow keys move the cursor like j and k", async ({ page }) => {
    await openDemo(page, route);
    await page.keyboard.press("ArrowDown");
    const first = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    await page.keyboard.press("ArrowDown");
    const second = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    expect(second).not.toBe(first);
    await page.keyboard.press("ArrowUp");
    expect(await page.locator(".tx-block.sel").getAttribute("data-tx-id")).toBe(first);
  });

  test("the keyboard cursor looks different from hover", async ({ page }) => {
    await openDemo(page, route);
    await page.keyboard.press("j");
    await page.locator(".tx-block").nth(4).hover();
    const style = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el);
          return `${s.backgroundColor}|${s.outlineStyle}|${s.boxShadow}`;
        });
    expect(await style(".tx-block.sel")).not.toBe(await style(".tx-block:hover:not(.sel)"));
  });

  test("a long pending name shows a title", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openDemo(page, route);
    const merchant = page.locator(".tx-block.pending .merchant").first();
    await expect(merchant).toHaveAttribute("title", /\S/);
  });

  test("the phone shows more rows above the fold", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openDemo(page, route);
    expect((await box(page, ".tx-block")).y).toBeLessThanOrEqual(400);
  });
});
