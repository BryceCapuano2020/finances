import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const MODES = [
  { value: "usual", option: "Month vs average", stat: /^Usual by Dec/, axis: /Dec \d+/ },
  {
    value: "week",
    option: "Week vs last week",
    stat: /^Last week by/,
    axis: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/,
  },
  { value: "month", option: "Month vs last month", stat: /^Nov by Dec/, axis: /Dec \d+/ },
  {
    value: "monthLastYear",
    option: "Month vs same month last year",
    stat: /^Dec 2029 by Dec/,
    axis: /Dec \d+/,
  },
] as const;

const hero = (page: Page) => page.locator('section[aria-label="Spending pace"]');

const choose = async (page: Page, option: string) => {
  await hero(page).locator(".compare .menu-trigger").click();
  await page.getByRole("button", { name: option, exact: true }).click();
};

const lineEndMatchesHero = async (page: Page) => {
  const number = (await hero(page).locator(".hero-number").innerText()).replace(/[^0-9]/g, "");
  await expect(hero(page).locator(".hchart-end")).toHaveCount(1);
  const note = (await hero(page).locator(".hchart-note.strong").textContent()) ?? "";
  expect(note.replace(/[^0-9]/g, "")).toBe(number);
};

for (const width of [1440, 375]) {
  test.describe(`compare modes at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const m of MODES) {
      test(`${m.value} switches the labels, axis, URL and line end`, async ({ page }) => {
        await openDemo(page, "/");
        await choose(page, m.option);
        await expect(page).toHaveURL(new RegExp(`cmp=${m.value}`));
        await expect(hero(page).locator(".hero-fig .label").first()).toHaveText(m.stat);
        const axis = await hero(page).locator("svg text[data-date]").allTextContents();
        expect(axis.length).toBeGreaterThan(1);
        for (const t of axis) expect(t).toMatch(m.axis);
        await lineEndMatchesHero(page);
        await expect(hero(page).locator(".hchart-note").first()).not.toContainText("undefined");
      });
    }

    test("modes without a complete reference are disabled and fall back to usual", async ({
      page,
    }) => {
      await page.goto("/?demo#/?cmp=year");
      await hero(page).locator(".hero-number").waitFor();
      await expect(hero(page).locator(".compare-chip")).toContainText("vs usual");
      await hero(page).locator(".compare .menu-trigger").click();
      await expect(page.getByRole("button", { name: "Year vs last year" })).toBeDisabled();
      await expect(page.getByRole("button", { name: "Month vs last month" })).toBeEnabled();
    });

    test("the choice survives a reload and the month stepper", async ({ page }) => {
      await openDemo(page, "/");
      await choose(page, "Month vs last month");
      await page.reload();
      await hero(page).locator(".hero-number").waitFor();
      await expect(hero(page).locator(".compare-chip")).toContainText("vs Nov");
      await page.goto("/?demo#/");
      await hero(page).locator(".hero-number").waitFor();
      await expect(hero(page).locator(".compare-chip")).toContainText("vs Nov");
      await page.getByRole("button", { name: "Previous month" }).click();
      await expect(hero(page).locator(".compare-chip")).toContainText("vs Oct");
    });
  });
}

test("week mode hides the month figures and keeps the reference stat", async ({ page }) => {
  await openDemo(page, "/");
  await choose(page, "Week vs last week");
  await expect(hero(page)).not.toContainText("Flex left");
  await expect(hero(page)).not.toContainText("Days left");
  await expect(hero(page)).not.toContainText("Projected");
  await expect(hero(page).locator(".hero-fig .label").first()).toHaveText(/^Last week by/);
});
