import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const flip = (page: Page) => page.locator("label.switch", { hasText: "Show cents" }).click();
const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });

const watchLeaving = (page: Page, selector: string) =>
  page.evaluate((target) => {
    const w = window as unknown as { __left: boolean };
    w.__left = false;
    new MutationObserver(() => {
      if (document.querySelector(`${target}.leaving`)) w.__left = true;
    }).observe(document.body, { subtree: true, childList: true, attributes: true });
  }, selector);

const sawLeaving = (page: Page) =>
  page.evaluate(() => (window as unknown as { __left: boolean }).__left);

test.describe("shell motion", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Settings opens downward after Wealth and the foot does not move", async ({ page }) => {
    await openDemo(page, "/spending");
    const settings = nav(page).getByRole("link", { name: /^Settings/ });
    const wealth = nav(page).getByRole("link", { name: /^Wealth/ });
    const wealthBox = await wealth.boundingBox();
    const settingsBox = await settings.boundingBox();
    expect(settingsBox?.y).toBeGreaterThan((wealthBox?.y ?? 0) + (wealthBox?.height ?? 0) - 1);
    const foot = await page.locator(".nav-foot").boundingBox();
    await settings.click();
    const display = nav(page).getByRole("link", { name: "Display" });
    await expect(display).toBeVisible();
    expect((await display.boundingBox())?.y).toBeGreaterThan(settingsBox?.y ?? 0);
    expect(await page.locator(".nav-foot").boundingBox()).toEqual(foot);
    await expect(page.locator(".nav-foot").getByRole("link", { name: /Settings/ })).toHaveCount(0);
  });

  test("a replaced toast updates in place and leaves with an exit", async ({ page }) => {
    await openDemo(page, "/settings/display");
    await flip(page);
    await expect(page.locator(".toast")).toContainText("Show cents on");
    await page.locator(".toast").evaluate((el) => {
      (el as HTMLElement & { __same: boolean }).__same = true;
    });
    await flip(page);
    await expect(page.locator(".toast")).toContainText("Show cents off");
    expect(
      await page.locator(".toast").evaluate((el) => (el as unknown as { __same?: boolean }).__same),
    ).toBe(true);
    await watchLeaving(page, ".toast");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(".toast")).toHaveCount(0);
    expect(await sawLeaving(page)).toBe(true);
  });

  test("a toast does not stretch the page card", async ({ page }) => {
    await openDemo(page, "/settings/display");
    const before = (await page.locator("main").boundingBox())?.height;
    await flip(page);
    await expect(page.locator(".toast")).toBeVisible();
    expect((await page.locator("main").boundingBox())?.height).toBe(before);
  });

  test("the palette keeps its list height while typing and leaves with an exit", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    await page.keyboard.press("Control+k");
    const list = page.locator(".palette-list");
    await expect(list).toBeVisible();
    const empty = (await list.boundingBox())?.height;
    await page.locator(".palette-input").fill("zzzzzz");
    await expect(list.getByText("No results")).toBeVisible();
    expect((await list.boundingBox())?.height).toBeCloseTo(empty ?? 0, 0);
    await watchLeaving(page, ".palette");
    await page.keyboard.press("Escape");
    await expect(page.locator(".palette")).toHaveCount(0);
    expect(await sawLeaving(page)).toBe(true);
  });

  test("the transaction drawer leaves with an exit", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.locator(".tx-main").nth(2).click();
    await expect(page.locator(".drawer")).toBeVisible();
    await watchLeaving(page, ".drawer");
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer")).toHaveCount(0);
    expect(await sawLeaving(page)).toBe(true);
  });

  test("hovering the sidebar search changes its background", async ({ page }) => {
    await openDemo(page, "/spending");
    const search = nav(page).getByRole("button", { name: /Search/ });
    const base = await search.evaluate((el) => getComputedStyle(el).backgroundColor);
    await search.hover();
    await expect
      .poll(() => search.evaluate((el) => getComputedStyle(el).backgroundColor))
      .not.toBe(base);
  });

  test("the sidebar meta row has a fixed height", async ({ page }) => {
    await openDemo(page, "/spending");
    const height = await page
      .locator(".nav-meta")
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBe(24);
  });

  test("clicking a chart with the mouse shows no focus ring", async ({ page }) => {
    await openDemo(page, "/spending");
    const plot = page.locator("[tabindex='0'][class*='plot']").first();
    await plot.click();
    expect(await plot.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
  });
});

test.describe("phone shell", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("a search button opens the palette by touch", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.locator(".palette")).toBeVisible();
  });

  test("transaction rows keep their own layout", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const row = page.locator(".tx-main").first();
    const rowBox = await row.boundingBox();
    const nameBox = await row.locator(".merchant").boundingBox();
    expect(Math.abs((nameBox?.x ?? 99) - (rowBox?.x ?? 0))).toBeLessThan(24);
    expect(await row.evaluate((el) => getComputedStyle(el).display)).toBe("grid");
  });

  test("route changes keep the Settings strip scrolling smoothly", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await goTo(page, "/settings/agents");
    const strip = page.locator(".roomhead .segmented");
    await expect(strip.locator('[aria-current="page"]')).toHaveText("Agents");
    expect(await strip.evaluate((el) => getComputedStyle(el).scrollBehavior)).toBe("smooth");
  });
});
