import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const amount = (text: string): string => text.match(/-?\$[\d,]+/)?.[0] ?? "";

const heroLeft = async (page: Page): Promise<string> => {
  const fig = page.locator(".hero-fig").filter({ hasText: "Flex left" }).locator(".value");
  await expect(fig).toHaveText(/\$/);
  return amount(await fig.innerText());
};

test.describe("net flex left in the sidebar", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("sidebar Plan figure matches the hero", async ({ page }) => {
    await openDemo(page, "/spending");
    const hero = await heroLeft(page);
    const plan = page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Plan/ })
      .locator(".room-figure");
    await expect(plan).toHaveText(/left$/);
    expect(amount(await plan.innerText())).toBe(hero);
  });
});
