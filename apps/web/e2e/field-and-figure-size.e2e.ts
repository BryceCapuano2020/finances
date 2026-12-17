import { expect, type Locator, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const style = (el: Locator) =>
  el.evaluate((node) => {
    const cs = getComputedStyle(node);
    return { fontSize: cs.fontSize, fontWeight: cs.fontWeight };
  });

const HEADLINE = { fontSize: "17px", fontWeight: "600" };

const finishReview = async (page: Page) => {
  await openDemo(page, "/review");
  for (let i = 0; i < 40; i++) {
    if (await page.locator(".rv-card.rv-done").count()) return;
    await page.keyboard.press("x");
    await page.waitForTimeout(100);
  }
};

test.describe("daily cap field on a 320px phone", () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });
  test("shows 100,000 in full", async ({ page }) => {
    await openDemo(page, "/settings/agents");
    const input = page.getByLabel("Daily cap for Claude");
    await input.fill("100,000");
    const clipped = await input.evaluate(
      (el: HTMLInputElement) => el.scrollWidth > el.clientWidth + 1,
    );
    expect(clipped).toBe(false);
  });
});

for (const size of [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
]) {
  test.describe(`date filter inputs at ${size.width}px`, () => {
    test.use({ viewport: size, hasTouch: true, isMobile: size.width < 768 });
    test("From and To placeholders fit", async ({ page }) => {
      await openDemo(page, "/spending/transactions");
      await page.getByRole("button", { name: "More filters" }).click();
      for (const name of ["From", "To"]) {
        const input = page.getByRole("textbox", { name, exact: true });
        await expect(input).toBeVisible();
        const m = await input.evaluate((el: HTMLInputElement) => {
          const cs = getComputedStyle(el);
          const ctx = document.createElement("canvas").getContext("2d");
          if (!ctx) throw new Error("no canvas");
          ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
          const needed =
            ctx.measureText(el.placeholder).width +
            Number.parseFloat(cs.paddingLeft) +
            Number.parseFloat(cs.paddingRight);
          return { width: el.getBoundingClientRect().width, needed };
        });
        expect(m.needed, `${name} placeholder`).toBeLessThanOrEqual(m.width);
      }
    });
  });
}

for (const size of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`headline figures at ${size.width}px`, () => {
    test.use({ viewport: size });
    test("Transactions month headline is 17px / 600", async ({ page }) => {
      await openDemo(page, "/spending/transactions?counted=2030-12");
      const value = page.locator('.hero-fig:has-text("Spent in") .value');
      await expect(value).toHaveText(/^\$/);
      expect(await style(value)).toEqual(HEADLINE);
    });
    test("finished Review card figures are 17px / 600", async ({ page }) => {
      await finishReview(page);
      const values = page.locator(".rv-done .rv-fig .value");
      await expect(values).toHaveCount(2);
      for (const i of [0, 1]) expect(await style(values.nth(i))).toEqual(HEADLINE);
    });
  });
}
