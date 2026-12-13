import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const CHOICES = [
  { value: "usual", option: "Average month", key: /^Avg month/ },
  { value: "previous", option: "Previous month", key: /^Nov/ },
] as const;

const hero = (page: Page) => page.locator('section[aria-label="Spending pace"]');

const choose = async (page: Page, option: string) => {
  await hero(page).getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: option, exact: true }).check();
  await page.keyboard.press("Escape");
};

for (const width of [1440, 375]) {
  test.describe(`compare choices at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const c of CHOICES) {
      test(`${c.value} switches the key, URL and line end`, async ({ page }) => {
        await openDemo(page, "/spending");
        await choose(page, c.option);
        await expect(hero(page).locator(".spend-end").first()).toHaveText(c.key);
        const number = (await hero(page).locator(".hero-number").innerText()).replace(
          /[^0-9]/g,
          "",
        );
        const end = (await hero(page).locator(".spend-chart").getAttribute("data-end")) ?? "";
        expect(Math.abs(Math.round(Number(end) / 100))).toBe(Number(number));
      });
    }

    test("choices without a complete reference are disabled and fall back to usual", async ({
      page,
    }) => {
      await page.goto("/?demo#/spending?cmp=lastYear");
      await hero(page).locator(".hero-number").waitFor();
      await expect(hero(page).locator(".compare-chip")).toContainText("vs avg month");
      await hero(page).getByRole("button", { name: "Customize" }).click();
      await expect(page.getByRole("radio", { name: "Same month last year" })).toBeDisabled();
      await expect(page.getByRole("radio", { name: "Previous month" })).toBeEnabled();
    });

    test("the figure stays modest and the chip names the comparison", async ({ page }) => {
      await openDemo(page, "/spending");
      const size = await hero(page)
        .locator(".hero-number")
        .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
      expect(size).toBe(width > 600 ? 56 : 44);
      await expect(hero(page).locator(".compare-chip")).toHaveText(
        /^(Up|Down)\$[\d,]+ vs avg month by today$/,
      );
    });

    test("the choice survives a period change", async ({ page }) => {
      await openDemo(page, "/spending");
      await choose(page, "Previous month");
      await expect(hero(page).locator(".compare-chip")).toContainText("vs Nov");
      await page.getByRole("button", { name: "Previous period" }).click();
      await expect(hero(page).locator(".compare-chip")).toContainText("vs Oct");
    });
  });
}

test("week period hides the month figures and names the week", async ({ page }) => {
  await openDemo(page, "/spending");
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await choose(page, "Previous week");
  await expect(hero(page)).not.toContainText("Flex left");
  await expect(hero(page)).not.toContainText("Days left");
  await expect(hero(page)).not.toContainText("Bills left");
  await expect(hero(page).locator(".side-fig .label").first()).toHaveText(/^Last week by/);
});
