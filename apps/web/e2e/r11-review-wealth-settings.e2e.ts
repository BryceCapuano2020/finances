import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const top = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => el.getBoundingClientRect().y);

const stepThroughCards = async (page: Page) => {
  const feet = new Set<number>();
  for (let i = 0; i < 12; i++) {
    feet.add(await top(page, ".rv-foot"));
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(60);
  }
  return { feet };
};

for (const [name, size] of [
  ["1440", { width: 1440, height: 900 }],
  ["375", { width: 375, height: 800 }],
] as const) {
  test(`review controls stay put across card types at ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openDemo(page, "/review");
    await page.locator(".rv-card").first().waitFor();
    const { feet } = await stepThroughCards(page);
    expect(feet.size).toBe(1);
  });
}

test("review footer keeps Undo on the same row on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openDemo(page, "/review");
  const foot = page.locator(".rv-foot");
  const height = (await foot.boundingBox())?.height ?? 0;
  expect(height).toBeLessThan(60);
  const bottom = await foot.evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
  expect(bottom).toBeLessThan(await page.evaluate(() => document.body.scrollHeight - 64));
});

test("the review picker leaves with an exit", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, "/review");
  const card = page.getByRole("region", { name: "Transaction" }).getByRole("heading", { level: 2 });
  await expect(card).toHaveText("Riley Chen");
  await page.keyboard.press("ArrowRight");
  await expect(card).toHaveText("Casey Lin");
  await page.keyboard.press("ArrowRight");
  await expect(card).toHaveText("Bluebird Coffee");
  await page.waitForTimeout(600);
  await page.locator("[data-other]").click();
  await expect(page.locator(".rv-pop")).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { __left: boolean };
    w.__left = false;
    new MutationObserver(() => {
      if (document.querySelector(".rv-pop.leaving")) w.__left = true;
    }).observe(document.body, { subtree: true, childList: true });
  });
  await page.keyboard.press("Escape");
  await expect(page.locator(".rv-pop")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __left: boolean }).__left)).toBe(true);
});

test("Wealth tables do not move when Performance arrives", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Performance can land before the runner looks, so the page notes where the table first showed.
  await page.addInitScript(() => {
    const seen = window as unknown as { __firstTableY?: number };
    new MutationObserver((_, observer) => {
      const table = document.querySelector(".accounts-grid");
      const card = table?.closest(".card");
      if (!table || !card || getComputedStyle(card).opacity === "0") return;
      seen.__firstTableY = table.getBoundingClientRect().y;
      observer.disconnect();
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await page.goto("/?demo#/wealth");
  await expect(page.locator(".investments:not(.held)")).toBeVisible();
  const table = page.locator(".accounts-grid").first();
  await expect(table).toBeVisible();
  const first = await page.evaluate(
    () => (window as unknown as { __firstTableY?: number }).__firstTableY,
  );
  expect((await table.boundingBox())?.y).toBe(first);
});

test("stale Details opens and closes inside a reveal", async ({ page }) => {
  await openDemo(page, "/wealth");
  const details = page.getByRole("button", { name: "Details" });
  await details.click();
  await expect(page.locator(".stale .reveal[data-open='true'] .stale-names")).toBeVisible();
  await details.click();
  await expect(page.locator(".stale .reveal")).toHaveCount(0);
});

test("the Rules editor opens and keeps a stable height", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, "/settings/rules");
  await page.locator(".rule-open").first().click();
  await expect(page.locator(".rules-editor:not(.leaving)")).toBeVisible();
  const first = (await page.locator(".rules-editor").boundingBox())?.height ?? 0;
  expect(first).toBeGreaterThanOrEqual(450);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".rules-editor")).toHaveCount(0);
  await page.locator("[data-new-rule]").click();
  await expect(page.locator(".rules-editor:not(.leaving)")).toBeVisible();
});

test("Connections Accounts expands inside a reveal", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  const toggle = page.locator(".px-link").first();
  await toggle.click();
  await expect(page.locator(".brow .reveal[data-open='true'] .brow-panel")).toBeVisible();
  await toggle.click();
  await expect(page.locator(".brow-panel")).toHaveCount(0);
});

test("settings page heads share one height", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const heights = new Set<number>();
  for (const room of [
    "Categories",
    "Rules",
    "Display",
    "Connections",
    "Agents",
    "Activity",
    "Data",
  ]) {
    await openDemo(page, `/settings/${room.toLowerCase()}`);
    const head = page.locator(".page-head");
    await expect(head).toHaveCount(1);
    await expect(head.getByRole("heading", { level: 1 })).toHaveText(room);
    const box = await head.boundingBox();
    expect(box).not.toBeNull();
    heights.add(box?.height ?? 0);
  }
  expect(heights.size).toBe(1);
});
