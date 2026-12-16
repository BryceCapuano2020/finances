import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const TAPPABLE = "button.chip, .chip button, .chip-delete, .rv-pick";

const highlights = (page: Page) =>
  page
    .locator(TAPPABLE)
    .evaluateAll((els) =>
      els.map((el) => getComputedStyle(el).getPropertyValue("-webkit-tap-highlight-color")),
    );

const ROOMS: Record<string, (page: Page) => Promise<void>> = {
  "/spending/transactions": async () => {},
  "/review": async (page) => {
    for (let i = 0; i < 5 && (await page.locator(TAPPABLE).count()) === 0; i++)
      await page.keyboard.press("j");
  },
};

for (const [route, reach] of Object.entries(ROOMS)) {
  test(`tappable chips on ${route} show no browser tap highlight`, async ({ page }) => {
    await openDemo(page, route);
    await reach(page);
    const colors = await highlights(page);
    expect(colors.length).toBeGreaterThan(0);
    expect(new Set(colors)).toEqual(new Set(["rgba(0, 0, 0, 0)"]));
  });
}

test("a saved-filter chip still looks pressed while held and when on", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const chip = page.locator(".chips .chip-group > .chip").first();
  const look = () =>
    chip.evaluate((el) =>
      [getComputedStyle(el).transform]
        .concat([el, el.parentElement as Element].map((e) => getComputedStyle(e).backgroundColor))
        .join(" "),
    );
  const box = await chip.boundingBox();
  await page.mouse.move((box?.x ?? 0) + 8, (box?.y ?? 0) + (box?.height ?? 0) / 2);
  await page.waitForTimeout(300);
  const off = await look();
  await page.mouse.down();
  await expect.poll(look).not.toBe(off);
  await page.mouse.up();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(0, 0);
  expect(await look()).not.toBe(off);
});
