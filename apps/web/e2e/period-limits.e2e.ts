import { expect, type Page, test } from "@playwright/test";

const hero = (page: Page) => page.locator('section[aria-label="Spending pace"]');
const strip = (page: Page) => page.locator('section[aria-label="Year strip"]');
const prev = (page: Page) => strip(page).getByRole("button", { name: "Previous period" });
const next = (page: Page) => strip(page).getByRole("button", { name: "Next period" });

const open = async (page: Page, hash: string) => {
  await page.goto(`/?demo#${hash}`);
  await hero(page).locator(".hero-number").waitFor();
};

for (const width of [1440, 375]) {
  test.describe(`period limits at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("previous stops at the first data month", async ({ page }) => {
      await open(page, "/spending");
      let steps = 0;
      while (await prev(page).isEnabled()) {
        await prev(page).click();
        steps++;
        expect(steps).toBeLessThan(40);
      }
      expect(steps).toBeGreaterThan(0);
      await expect(prev(page)).toBeDisabled();
      await expect(next(page)).toBeEnabled();
    });

    test("next month is upcoming and next stops there", async ({ page }) => {
      await open(page, "/spending");
      await expect(hero(page).getByText("Upcoming")).toHaveCount(0);
      await next(page).click();
      await expect(hero(page).locator("h1")).toHaveText("January 2031");
      await expect(hero(page).getByText("Upcoming")).toBeVisible();
      await expect(next(page)).toBeDisabled();
    });

    test("a link past the range clamps to next month", async ({ page }) => {
      await open(page, "/spending?p=month:2035-05-01");
      await expect(hero(page).locator("h1")).toHaveText("January 2031");
      await expect(next(page)).toBeDisabled();
    });

    test("a link before the data clamps to the first data month", async ({ page }) => {
      await open(page, "/spending?p=month:2020-05-01");
      await expect(prev(page)).toBeDisabled();
    });

    test("a compare without data says Not enough history", async ({ page }) => {
      await open(page, "/spending");
      while (await prev(page).isEnabled()) await prev(page).click();
      await expect(hero(page).locator(".compare-chip")).toHaveText("Not enough history");
    });
  });
}
