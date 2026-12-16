import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: Page) => page.locator(".rv-card").first();
const confirm = (page: Page) => card(page).getByRole("button", { name: /Confirm/ });
const count = async (page: Page) =>
  Number((await page.locator(".rv-count strong").innerText()).trim());

const sizes = [
  { name: "1440", width: 1440, height: 900 },
  { name: "390", width: 390, height: 844 },
];

for (const size of sizes) {
  test.describe(`Review acts once per press at ${size.name}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await openDemo(page, "/review");
    });

    test("a double click on Confirm confirms one card", async ({ page }) => {
      const before = await count(page);
      await confirm(page).dblclick();
      await expect(page.locator(".toast")).toHaveCount(1);
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      expect(await count(page)).toBe(before - 1);
    });

    test("a triple click on Confirm confirms one card", async ({ page }) => {
      const before = await count(page);
      await confirm(page).click({ clickCount: 3 });
      await expect(page.locator(".toast")).toHaveCount(1);
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      expect(await count(page)).toBe(before - 1);
    });

    test("a triple click on Exclude acts once", async ({ page }) => {
      const exclude = card(page).getByRole("button", { name: /Exclude/ });
      for (let i = 0; i < 40 && (await exclude.count()) === 0; i++) await page.keyboard.press("j");
      await expect(exclude).toHaveCount(1);
      await page.waitForTimeout(600);
      const before = await count(page);
      await exclude.click({ clickCount: 3 });
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      expect(await count(page)).toBe(before - 1);
    });

    test("a double click on a category pick acts once", async ({ page }) => {
      const pick = card(page).locator('button[aria-keyshortcuts="1"]');
      for (let i = 0; i < 40 && (await pick.count()) === 0; i++) await page.keyboard.press("j");
      await page.waitForTimeout(600);
      const before = await count(page);
      await pick.dblclick();
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      expect(await count(page)).toBe(before - 1);
    });

    test("a click after the next card settles confirms it", async ({ page }) => {
      const before = await count(page);
      await confirm(page).click();
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      await page.waitForTimeout(600);
      await confirm(page).click();
      await expect(page.locator(".rv-progress .done")).toHaveCount(2);
      expect(await count(page)).toBe(before - 2);
    });

    test("a held E confirms one card", async ({ page }) => {
      const before = await count(page);
      await page.keyboard.down("e");
      for (let i = 0; i < 4; i++) await page.keyboard.down("e");
      await page.keyboard.up("e");
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      await page.waitForTimeout(300);
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      expect(await count(page)).toBe(before - 1);
    });

    test("three separate E presses confirm three cards", async ({ page }) => {
      const before = await count(page);
      for (let i = 0; i < 3; i++) await page.keyboard.press("e");
      await expect(page.locator(".rv-progress .done")).toHaveCount(3);
      expect(await count(page)).toBe(before - 3);
    });
  });
}

test.describe("touch at 390", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  const MAX_GAP_MS = 300;
  const ATTEMPTS = 5;

  const tapBurst = async (page: Page, gaps: number[]) => {
    const box = await confirm(page).boundingBox();
    if (!box) throw new Error("no Confirm box");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.evaluate(() => {
      const w = window as unknown as { __at: number[] };
      w.__at = [];
      document.addEventListener("click", () => w.__at.push(performance.now()), true);
    });
    await page.touchscreen.tap(x, y);
    for (const gap of gaps) {
      await page.waitForTimeout(gap);
      await page.touchscreen.tap(x, y);
    }
    const at = await page.evaluate(() => (window as unknown as { __at: number[] }).__at);
    return at.slice(1).map((t, i) => Math.round(t - (at[i] ?? 0)));
  };

  const tapsAt = async (page: Page, gaps: number[]) => {
    const tried: number[][] = [];
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      if (attempt > 0) {
        await page.reload();
        await page.locator("main h1").waitFor();
      }
      const measured = await tapBurst(page, gaps);
      if (measured.some((gap) => gap >= MAX_GAP_MS)) {
        tried.push(measured);
        continue;
      }
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      await page.waitForTimeout(500);
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      return;
    }
    throw new Error(
      `machine too slow to tap in time: all ${ATTEMPTS} attempts had a click gap of ${MAX_GAP_MS} ms or more. Measured gaps (ms) per attempt: ${tried.map((g) => `[${g.join(", ")}]`).join(" ")}`,
    );
  };

  const bursts: [string, number[]][] = [
    ["2 instant taps", [0]],
    ["a double tap 150 ms apart", [150]],
    ["a double tap 170 ms apart, about 230 between clicks", [170]],
    ["3 instant taps", [0, 0]],
    ["a triple tap at 0, 90 and 123 ms", [90, 33]],
    ["a 4 tap burst", [0, 0, 0]],
  ];
  for (const [name, gaps] of bursts) {
    test(`${name} on Confirm confirm one card`, async ({ page }) => {
      await openDemo(page, "/review");
      await tapsAt(page, gaps);
    });
  }

  test("Next then Confirm 100 ms apart by touch applies both", async ({ page }) => {
    await openDemo(page, "/review");
    const before = await card(page).locator("h2").innerText();
    await page.getByRole("button", { name: "Next" }).tap();
    await page.waitForTimeout(100);
    const second = await card(page).locator("h2").innerText();
    expect(second).not.toBe(before);
    await confirm(page).tap();
    await expect(page.locator(".rv-progress .done")).toHaveCount(1);
  });
});
