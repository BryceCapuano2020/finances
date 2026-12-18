import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const route = "/spending/transactions";

const filterBox = (page: Page) => page.locator(".filters-block").boundingBox();

for (const width of [1280, 1024]) {
  test.describe(`drawer at ${width}`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("the editor floats over the list and nothing reflows", async ({ page }) => {
      await openDemo(page, route);
      const filtersBefore = await filterBox(page);
      const listBefore = await page.locator(".with-panel, .card").first().boundingBox();
      const row = page.locator('[data-tx-id="t-dinner"] .tx-main');
      const before = await row.boundingBox();
      const categories = await page.locator(".tx-main > :nth-child(2)").first().isVisible();
      await row.click();
      await expect(page.locator(".drawer")).toBeVisible();
      await page.waitForTimeout(400);
      const filtersAfter = await filterBox(page);
      const listAfter = await page.locator(".with-panel .card").boundingBox();
      const after = await row.boundingBox();
      const drawer = await page.locator(".drawer").boundingBox();
      expect(Math.round(filtersAfter?.height ?? 0)).toBe(Math.round(filtersBefore?.height ?? 0));
      expect(Math.round(filtersAfter?.width ?? 0)).toBe(Math.round(filtersBefore?.width ?? 0));
      expect(Math.round(listAfter?.width ?? 0)).toBe(Math.round(listBefore?.width ?? 0));
      expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThanOrEqual(2);
      expect(Math.round(after?.width ?? 0)).toBe(Math.round(before?.width ?? 0));
      expect(await page.locator(".tx-main > :nth-child(2)").first().isVisible()).toBe(categories);
      const listRight = (listAfter?.x ?? 0) + (listAfter?.width ?? 0);
      expect(drawer?.x ?? 0).toBeLessThan(listRight - 100);
      expect((drawer?.x ?? 0) + (drawer?.width ?? 0)).toBeLessThanOrEqual(listRight + 1);
      expect(drawer?.y ?? 0).toBeGreaterThanOrEqual((filtersAfter?.y ?? 0) + 0);
    });
  });
}

test.describe("history", () => {
  const leaves = async (page: Page) => {
    await page.goBack();
    await page.waitForTimeout(200);
    return !(await page.url()).includes("spending/transactions");
  };

  test("Close leaves no dead history entry", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").nth(2).click();
    await expect(page.locator(".drawer")).toBeVisible();
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(page.locator(".drawer")).toHaveCount(0);
    await expect(page).not.toHaveURL(/tx=/);
    expect(await leaves(page)).toBe(true);
  });

  test("Escape leaves no dead history entry after switching rows", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").nth(2).click();
    await page.locator(".tx-main").nth(4).click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer")).toHaveCount(0);
    expect(await leaves(page)).toBe(true);
  });

  test("the highlight follows the open row through Back and Forward", async ({ page }) => {
    await openDemo(page, route);
    const a = page.locator(".tx-block").nth(2);
    const b = page.locator(".tx-block").nth(4);
    const idA = (await a.getAttribute("data-tx-id")) ?? "";
    const idB = (await b.getAttribute("data-tx-id")) ?? "";
    await a.locator(".tx-main").click();
    await b.locator(".tx-main").click();
    await expect(page.locator(".tx-block.sel")).toHaveAttribute("data-tx-id", idB);
    await page.goBack();
    await expect(page.locator(".drawer")).toHaveCount(0);
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`tx=${idB}`));
    await expect(page.locator(".tx-block.sel")).toHaveAttribute("data-tx-id", idB);
    await expect(page.locator(".drawer h2")).toHaveText(
      (await b.locator(".merchant-name").innerText()).trim(),
    );
    expect(idA).not.toBe(idB);
  });
});

test.describe("date fields", () => {
  test("Clear resets a bad entry in an empty From", async ({ page }) => {
    await openDemo(page, route);
    await page.getByRole("searchbox", { name: "Search" }).fill("market");
    await page.getByRole("button", { name: "More filters" }).click();
    const from = page.getByLabel("From", { exact: true });
    await from.fill("2026-02-30");
    await from.blur();
    await expect(from).toHaveAttribute("aria-invalid", "true");
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await expect(from).toHaveAttribute("aria-invalid", "false");
  });

  test("Enter and Escape keep focus in the field", async ({ page }) => {
    await openDemo(page, route);
    await page.getByRole("button", { name: "More filters" }).click();
    const from = page.getByLabel("From", { exact: true });
    await from.fill("2026-12-02");
    await from.press("Enter");
    await expect(page).toHaveURL(/from=2026-12-02/);
    await expect(from).toBeFocused();
    await from.fill("2026-11-01");
    await from.press("Escape");
    await expect(from).toBeFocused();
    await expect(page).toHaveURL(/from=2026-12-02/);
  });

  test("Enter and Escape keep focus in the sinking fund date", async ({ page }) => {
    await openDemo(page, "/budget");
    const date = page.getByLabel("Due date for Travel");
    await date.fill("2027-03-04");
    await date.press("Enter");
    await expect(date).toBeFocused();
    await date.fill("2027-05-06");
    await date.press("Escape");
    await expect(date).toBeFocused();
  });
});

test.describe("inline category", () => {
  test("c then a category shows a toast whose Undo reverts category and reviewed", async ({
    page,
  }) => {
    await openDemo(page, route);
    await page.keyboard.press("j");
    const selected = page.locator(".tx-block.sel");
    const id = (await selected.getAttribute("data-tx-id")) ?? "";
    const row = page.locator(`[data-tx-id="${id}"]`);
    const category = row.locator(".tx-main > :nth-child(2)");
    const before = (await category.innerText()).trim();
    const target = before.startsWith("Restaurants") ? "Groceries" : "Restaurants";
    const wasUnreviewed = (await row.getAttribute("class"))?.includes("unreviewed") ?? false;
    await page.keyboard.press("c");
    await page.locator(".picker-input").fill(target);
    await page.keyboard.press("Enter");
    const toast = page.locator(".toast");
    await expect(toast).toContainText(target);
    await expect(category).toContainText(target);
    await expect(row).not.toHaveClass(/unreviewed/);
    await toast.getByRole("button", { name: "Undo" }).click();
    await expect(category).toContainText(before);
    if (wasUnreviewed) await expect(row).toHaveClass(/unreviewed/);
  });
});

test("a transfer out shows no minus in the grey transfer tone and a transfer in keeps its plus", async ({
  page,
}) => {
  await openDemo(page, route);
  const out = page.locator(".tx-block", { hasText: "Transfer to Savings" }).first();
  await expect(out.locator(".num.r")).toHaveText(/^\$1,000$/);
  await expect(out.locator(".num.r")).toHaveClass(/muted/);
  const into = page.locator(".tx-block", { hasText: "Transfer from Checking" }).first();
  await expect(into.locator(".num.r")).toHaveText(/^\+\$1,000$/);
});

for (const width of [1440, 375]) {
  test.describe(`no saved filters at ${width}`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("the list sits one section gap below the filters", async ({ page }) => {
      await openLive(page, route, { "GET /api/saved-filters": (r) => r.fulfill({ json: [] }) });
      await expect(page.locator(".tx-row").first()).toBeVisible();
      const filters = await page.locator(".filters-block .filters").boundingBox();
      const card = await page.locator("main .card").first().boundingBox();
      const gap = (card?.y ?? 0) - ((filters?.y ?? 0) + (filters?.height ?? 0));
      const mainGap = await page
        .locator("main")
        .evaluate((m) => parseFloat(getComputedStyle(m).rowGap));
      expect(Math.round(gap)).toBe(Math.round(mainGap));
    });
  });
}
