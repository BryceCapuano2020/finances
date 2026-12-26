import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const headingLevels = (page: import("@playwright/test").Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main h1, main h2, main h3")].map((h) => Number(h.tagName[1])),
  );

const noSkips = (levels: number[]) =>
  levels.every((level, i) => i === 0 || level <= (levels[i - 1] ?? 0) + 1);

test.describe("A1 listbox and combobox semantics", () => {
  test("a Select popover is a named group of buttons", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const trigger = page.getByRole("button", { name: /^Account/ }).first();
    await trigger.click();
    const list = page.locator(".menu-popover");
    await expect(list).toBeVisible();
    await expect(list).toHaveAccessibleName(/\w/);
    await expect(trigger).toHaveAttribute("aria-controls", (await list.getAttribute("id")) ?? "");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(list.getByRole("option")).toHaveCount(0);
    const buttons = list.locator("button.menu-option");
    expect(await buttons.count()).toBeGreaterThan(1);
    await expect(list.locator('button.menu-option[aria-pressed="true"]')).toHaveCount(1);
    await expect(list.locator('button.menu-option[aria-pressed="false"]').first()).toBeVisible();
    await expect(list.getByRole("group").getByRole("button", { pressed: true })).toHaveText("Only");
    await expect(buttons.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(buttons.nth(1)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });

  test("the palette input is a combobox that tracks the active option", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.keyboard.press("Control+k");
    const box = page.getByRole("combobox");
    await expect(box).toHaveAttribute("aria-expanded", "true");
    const list = page.getByRole("listbox");
    await expect(box).toHaveAttribute("aria-controls", (await list.getAttribute("id")) ?? "");
    const options = list.getByRole("option");
    const first = await options.first().getAttribute("id");
    await expect(box).toHaveAttribute("aria-activedescendant", first ?? "");
    await page.keyboard.press("ArrowDown");
    await expect(box).toHaveAttribute(
      "aria-activedescendant",
      (await options.nth(1).getAttribute("id")) ?? "",
    );
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("A3 heading order", () => {
  for (const [name, route] of [
    ["Transactions", "/spending/transactions"],
    ["category page", "/spending/category/groceries"],
  ] as const) {
    test(`${name} skips no heading level`, async ({ page }) => {
      await openDemo(page, route);
      expect(noSkips(await headingLevels(page))).toBe(true);
    });
  }

  test("merchant page skips no heading level", async ({ page }) => {
    await openDemo(page, "/spending/merchant/Corner%20Market");
    await expect(page.getByRole("heading", { level: 3 })).toHaveCount(0);
    expect(noSkips(await headingLevels(page))).toBe(true);
  });
});

for (const width of [1440, 390]) {
  test(`A3: promoted headings keep their look at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page, "/spending/transactions");
    const day = page.locator("h2.day-head").first();
    expect(await day.evaluate((el) => getComputedStyle(el).fontSize)).toBe("12px");
    await page.screenshot({
      path: `test-results/shots/shots/webn-a3-transactions-${width}.png`,
    });
    await openDemo(page, "/spending/category/groceries");
    const section = page.locator(".obj-section h2.label").first();
    expect(await section.evaluate((el) => getComputedStyle(el).fontSize)).toBe("12px");
    await page.screenshot({
      path: `test-results/shots/shots/webn-a3-category-${width}.png`,
    });
    for (const path of ["/spending/category/groceries", "/spending/merchant/Corner%20Market"]) {
      await openDemo(page, path);
      const look = await page
        .locator(".obj-section h2.label")
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.color, s.fontWeight, s.fontSize, s.letterSpacing];
        });
      expect(look).toEqual(["rgb(107, 102, 92)", "500", "12px", "normal"]);
    }
  });
}
