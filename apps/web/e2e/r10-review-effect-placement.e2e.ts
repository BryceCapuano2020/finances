import { expect, type Page, test } from "@playwright/test";
import { openDemo, previewSettled } from "./helpers.ts";

const card = (page: Page) => page.locator(".rv-card").first();

const reach = async (page: Page, selector: string) => {
  for (let i = 0; i < 60 && !(await card(page).locator(selector).count()); i++)
    await page.keyboard.press("j");
  await expect(card(page).locator(selector).first()).toBeVisible();
};

const hoverChange = async (page: Page, selector: string) => {
  for (let i = 0; i < 60; i++) {
    if (await card(page).locator(selector).count()) {
      const actions = card(page).locator(".rv-action:not(.vacant)");
      for (let a = 0; a < (await actions.count()); a++) {
        await page.mouse.move(0, 0);
        await actions.nth(a).hover();
        await previewSettled(page);
        if (await page.locator(".rv-effect").count()) return;
      }
    }
    await page.mouse.move(0, 0);
    await page.keyboard.press("j");
  }
  throw new Error(`no ${selector} card changes spending`);
};

const overlaps = async (page: Page) => {
  const effect = await page.locator(".rv-effect").boundingBox();
  expect(effect).not.toBeNull();
  const buttons = card(page).locator(".rv-pick");
  for (let i = 0; i < (await buttons.count()); i++) {
    const b = await buttons.nth(i).boundingBox();
    if (!effect || !b) continue;
    const apart =
      effect.y + effect.height <= b.y ||
      b.y + b.height <= effect.y ||
      effect.x + effect.width <= b.x ||
      b.x + b.width <= effect.x;
    expect(apart).toBe(true);
  }
};

for (const [width, height] of [
  [1440, 900],
  [375, 812],
] as const) {
  test.describe(`effect placement at ${width}`, () => {
    test.use({ viewport: { width, height } });

    for (const [name, selector] of [
      ["payback card", "[data-payback-match]"],
      ["normal card", ".rv-pick"],
    ] as const) {
      test(`the Spent preview covers no category button on the ${name}`, async ({ page }) => {
        await openDemo(page, "/review");
        await reach(page, selector);
        await hoverChange(page, selector);
        const before = await card(page).boundingBox();
        await expect(page.locator(".rv-effect")).toHaveCount(1);
        await overlaps(page);
        expect(await card(page).boundingBox()).toEqual(before);
        if (width === 1440 && name === "payback card")
          await page.screenshot({
            path: "/private/tmp/claude-501/s/004903207650/scratchpad/r10-B-hover-1440.png",
          });
      });
    }
  });
}
