import { expect, type Locator, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const LONG_FUND =
  "Zürich_Café_Lebensmittelgeschäftsverwaltungsgesellschaft_Überlänge_Name_ohne_Leerzeichen_".repeat(
    2,
  );
const LONG_MERCHANT = "A".repeat(120);

const snapshotWith = (change: (s: ReturnType<typeof demoSnapshot>) => void) => {
  const s = demoSnapshot();
  change(s);
  return s;
};

const openWith = async (
  page: Page,
  route: string,
  change: (s: ReturnType<typeof demoSnapshot>) => void,
) => {
  await openLive(page, route, {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snapshotWith(change)) }),
    "GET /api/transactions": (r) =>
      r.fulfill({
        contentType: "application/json",
        body: JSON.stringify(snapshotWith(change).transactions),
      }),
  });
  await page.locator("main h1").waitFor();
};

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("no box");
  return box;
};

const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [320, 390]) {
  test(`a long toast message keeps Undo on screen at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await openWith(page, "/budget", (s) => {
      for (const c of s.categories) c.name = LONG_FUND;
    });
    const remove = page.getByRole("button", { name: /^Remove fund/ }).first();
    await remove.scrollIntoViewIfNeeded();
    await remove.click();
    const action = page.locator(".toast-action");
    await action.waitFor();
    const toast = await boxOf(page.locator(".toast"));
    const box = await boxOf(action);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(toast.x).toBeGreaterThanOrEqual(0);
    expect(toast.x + toast.width).toBeLessThanOrEqual(width);
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
  });
}

for (const [width, height] of [
  [320, 700],
  [390, 844],
  [1280, 800],
] as const) {
  test(`a long unbroken merchant keeps Close on screen at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openWith(page, "/spending/transactions", (s) => {
      for (const t of s.transactions) t.merchant = LONG_MERCHANT;
    });
    await page.locator(".tx-main").first().click();
    const drawer = page.locator(".drawer");
    await drawer.waitFor();
    await page.waitForTimeout(400);
    const close = await boxOf(page.locator("button[aria-label='Close details']"));
    expect(close.x).toBeGreaterThanOrEqual(0);
    expect(close.x + close.width).toBeLessThanOrEqual(width);
    const title = await page.locator(".drawer .panel-title").evaluate((h) => ({
      height: h.getBoundingClientRect().height,
      line: Number.parseFloat(getComputedStyle(h).lineHeight),
    }));
    expect(title.height).toBeLessThanOrEqual(2 * title.line + 1);
    const overflow = await drawer.evaluate((d) => d.scrollWidth - d.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
  });
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  test(`wheel over the open panel does not scroll the page at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?demo#/spending/transactions");
    await page.locator("main h1").waitFor();
    await page.locator(".tx-main").nth(2).click();
    await page.locator(".drawer").waitFor();
    await page.waitForTimeout(400);
    const before = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
    await page.mouse.move(width - 100, 400);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
    expect(after).toBe(before);
    // Wheel on the page behind the sheet (390) is blocked by the scrim; at 1280 the page stays scrollable.
  });
}
