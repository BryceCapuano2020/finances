import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const amount = (text: string): string => text.match(/-?\$[\d,]+/)?.[0] ?? "";

const heroLeft = async (page: Page): Promise<string> => {
  const fig = page.locator(".hero-fig").filter({ hasText: "Flex left" }).locator(".value");
  await expect(fig).toHaveText(/\$/);
  return amount(await fig.innerText());
};

const budgetLeft = async (page: Page): Promise<string> => {
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  const fig = page
    .locator('section[aria-label="Budget pace"] .tile')
    .filter({ hasText: "Flexible left" })
    .locator(".value");
  await expect(fig).toHaveText(/\$/);
  return amount(await fig.innerText());
};

for (const width of [1440, 375]) {
  test.describe(`net flex left at ${width}`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("hero and Budget page show the same left amount", async ({ page }) => {
      await openDemo(page, "/spending");
      const hero = await heroLeft(page);
      await page.goto("/?demo#/plan");
      await page.locator("main h1").waitFor();
      expect(await budgetLeft(page)).toBe(hero);
    });
  });
}

test.describe("net flex left in the sidebar", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("sidebar Plan figure matches the hero and the Budget page", async ({ page }) => {
    await openDemo(page, "/spending");
    const hero = await heroLeft(page);
    const plan = page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Plan/ })
      .locator(".room-figure");
    await expect(plan).toHaveText(/left$/);
    expect(amount(await plan.innerText())).toBe(hero);
    await page.goto("/?demo#/plan");
    await page.locator("main h1").waitFor();
    expect(await budgetLeft(page)).toBe(hero);
  });
});
