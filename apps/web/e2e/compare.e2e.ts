import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const MODES = [
  { value: "usual", option: "Month vs average", key: /^Usual/ },
  { value: "week", option: "Week vs last week", key: /^Last week/ },
  { value: "month", option: "Month vs last month", key: /^Nov/ },
] as const;

const hero = (page: Page) => page.locator('section[aria-label="Spending pace"]');

const choose = async (page: Page, option: string) => {
  await hero(page).locator(".compare .menu-trigger").click();
  await page.getByRole("button", { name: option, exact: true }).click();
};

for (const width of [1440, 375]) {
  test.describe(`compare modes at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const m of MODES) {
      test(`${m.value} switches the key, URL and line end`, async ({ page }) => {
        await openDemo(page, "/spending");
        await choose(page, m.option);
        await expect(page).toHaveURL(new RegExp(`cmp=${m.value}`));
        await expect(hero(page).locator(".spend-key span").first()).toHaveText(m.key);
        const number = (await hero(page).locator(".hero-number").innerText()).replace(
          /[^0-9]/g,
          "",
        );
        const end = (await hero(page).locator(".spend-chart").getAttribute("data-end")) ?? "";
        expect(Math.round(Number(end) / 100)).toBe(Number(number));
      });
    }

    test("modes without a complete reference are disabled and fall back to usual", async ({
      page,
    }) => {
      await page.goto("/?demo#/spending?cmp=year");
      await hero(page).locator(".hero-number").waitFor();
      await expect(hero(page).locator(".compare-chip")).not.toContainText("vs");
      await hero(page).locator(".compare .menu-trigger").click();
      await expect(page.getByRole("button", { name: "Year vs last year" })).toBeDisabled();
      await expect(
        page.getByRole("button", { name: "Month vs same month last year" }),
      ).toBeDisabled();
      await expect(page.getByRole("button", { name: "Month vs last month" })).toBeEnabled();
    });

    test("the hero figure stays modest and the usual chip shows only the change", async ({
      page,
    }) => {
      await openDemo(page, "/spending");
      const size = await hero(page)
        .locator(".hero-number")
        .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
      expect(size).toBe(width > 600 ? 56 : 44);
      await expect(hero(page).locator(".compare-chip")).toHaveText(/^[↑↓]\s*\$[\d,]+$/);
    });

    test("the choice survives a reload and the month stepper", async ({ page }) => {
      await openDemo(page, "/spending");
      await choose(page, "Month vs last month");
      await page.reload();
      await hero(page).locator(".hero-number").waitFor();
      await expect(hero(page).locator(".compare-chip")).toContainText("vs Nov");
      await page.goto("/?demo#/spending");
      await hero(page).locator(".hero-number").waitFor();
      await expect(hero(page).locator(".compare-chip")).toContainText("vs Nov");
      await page.getByRole("button", { name: "Previous month" }).click();
      await expect(hero(page).locator(".compare-chip")).toContainText("vs Oct");
    });
  });
}

test("week mode hides the month figures", async ({ page }) => {
  await openDemo(page, "/spending");
  await choose(page, "Week vs last week");
  await expect(hero(page)).not.toContainText("Flex left");
  await expect(hero(page)).not.toContainText("Days left");
  await expect(hero(page)).not.toContainText("Bills left");
  await expect(hero(page).locator(".hero-fig .label").first()).toHaveText(/^Last week by/);
});
