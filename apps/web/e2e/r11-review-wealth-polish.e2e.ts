import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} has no box`);
  return b;
};

for (const [name, size] of [
  ["1440", { width: 1440, height: 900 }],
  ["375", { width: 375, height: 800 }],
] as const) {
  test(`review controls share the progress row and never move at ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openDemo(page, "/review");
    await page.locator(".rv-card").first().waitFor();
    const prev = page.getByRole("button", { name: /Previous/ });
    const next = page.getByRole("button", { name: /Next/ }).first();
    const undo = page.getByRole("button", { name: /Undo/ });
    const bar = page.locator(".rv-progress");
    const barBox = await box(page, ".rv-progress");
    const row = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())?.y ?? -1;
    expect(Math.abs((await row(prev)) + 22 - (barBox.y + barBox.height / 2))).toBeLessThan(4);
    expect(Math.abs((await row(undo)) + 22 - (barBox.y + barBox.height / 2))).toBeLessThan(4);
    const prevBox = await prev.boundingBox();
    const undoBox = await undo.boundingBox();
    expect((prevBox?.x ?? 0) + (prevBox?.width ?? 0)).toBeLessThanOrEqual(barBox.x + 1);
    expect(undoBox?.x ?? 0).toBeGreaterThanOrEqual(barBox.x + barBox.width - 1);
    await expect(bar).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      size.width,
    );
    const cardTop = (await box(page, ".rv-card")).y;
    expect((await next.boundingBox())?.y ?? 0).toBeLessThan(cardTop);
    const ys = new Set<string>();
    for (let i = 0; i < 12; i++) {
      ys.add(JSON.stringify([await row(prev), await row(next), await row(undo)]));
      ys.add(JSON.stringify(await box(page, ".rv-progress")));
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(60);
    }
    expect(ys.size).toBe(2);
  });
}

test("the review stage takes the card's natural height", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, "/review");
  const stage = page.locator(".rv-stage");
  const card = await box(page, ".rv-stage .rv-card");
  expect((await stage.boundingBox())?.height ?? 0).toBeLessThanOrEqual(card.height + 1);
});

test("review controls are icon only on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openDemo(page, "/review");
  for (const name of [/Previous/, /Next/, /Undo/]) {
    const b = await page.getByRole("button", { name }).first().boundingBox();
    expect(b?.width ?? 99).toBeLessThanOrEqual(48);
  }
});

test("the Wealth change chip is an arrow and a figure", async ({ page }) => {
  await openDemo(page, "/wealth");
  const chip = page.locator('section[aria-label="Net worth"] .stat-line .chip');
  await expect(chip.locator("svg")).toHaveCount(1);
  await expect(chip.locator("[aria-hidden='true']:not(svg)")).toHaveText(/^\$[\d,]+$/);
});

test("rules are numbered 1 to n in the order shown", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await page.locator(".rules-unused summary").click();
  const numbers = await page.locator(".rule-number").allTextContents();
  expect(numbers).toEqual(numbers.map((_, i) => String(i + 1)));
});

test("Activity hides zero chips", async ({ page }) => {
  await openDemo(page, "/settings/activity");
  await page.locator(".act-pill").first().waitFor();
  const texts = await page.locator(".act-pill").allTextContents();
  expect(texts.filter((t) => /^0 (updated|removed)/.test(t))).toEqual([]);
});

test("the Transactions search has no visible label and keeps its name", async ({ page }) => {
  await openDemo(page, "/transactions");
  await expect(page.getByRole("searchbox", { name: "Search" })).toBeVisible();
  await expect(page.locator(".field.search")).toHaveText("");
});
