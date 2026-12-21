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

    test("a click right after an undo key is not taken for a double tap", async ({ page }) => {
      const before = await count(page);
      // Runs inside the page so the three steps sit well inside the re-tap window.
      await page.evaluate(async () => {
        const frames = () =>
          new Promise<void>((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          );
        const confirm = () =>
          document
            .querySelector<HTMLButtonElement>('.rv-card [data-action="review.confirm"]')
            ?.click();
        confirm();
        await frames();
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", { key: "z", metaKey: true, bubbles: true }),
        );
        await frames();
        confirm();
      });
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      expect(await count(page)).toBe(before - 1);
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

test.describe("touch at 390", { tag: "@timing" }, () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  const TOUCH_MS = 10;
  const BUSY_MS = 600;

  const tapAt = async (page: Page, gaps: number[]) => {
    const box = await confirm(page).boundingBox();
    if (!box) throw new Error("no Confirm box");
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const cdp = await page.context().newCDPSession(page);
    const startMs = await page.evaluate((busy) => {
      const w = window as unknown as { __clicks: { at: number; detail: number }[] };
      w.__clicks = [];
      document.addEventListener(
        "click",
        (e) => w.__clicks.push({ at: e.timeStamp, detail: e.detail }),
        true,
      );
      window.addEventListener("click", () => {
        const until = performance.now() + busy;
        while (performance.now() < until);
      });
      return performance.timeOrigin + performance.now();
    }, BUSY_MS);
    const starts = gaps.reduce((at, gap) => [...at, (at.at(-1) ?? 0) + gap], [0]);
    for (const start of starts) {
      for (const [type, ms] of [
        ["touchStart", start],
        ["touchEnd", start + TOUCH_MS],
      ] as const)
        await cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchStart" ? [point] : [],
          timestamp: (startMs + ms) / 1000,
        });
    }
    const clicks = () =>
      page.evaluate(
        () => (window as unknown as { __clicks: { at: number; detail: number }[] }).__clicks,
      );
    await expect.poll(async () => (await clicks()).length).toBe(starts.length);
    const at = (await clicks()).map((c) => c.at);
    const measured = at.slice(1).map((t, i) => t - (at[i] ?? 0));
    for (const [i, gap] of measured.entries())
      expect(Math.abs(gap - (gaps[i] ?? 0))).toBeLessThan(2);
  };

  const bursts: [string, number[]][] = [
    ["2 instant taps", [TOUCH_MS]],
    ["a double tap 150 ms apart", [150]],
    ["a double tap 170 ms apart", [170]],
    ["a double tap 230 ms apart", [230]],
    ["a double tap 290 ms apart", [290]],
    ["3 instant taps", [TOUCH_MS, TOUCH_MS]],
    ["a triple tap at 0, 90 and 123 ms", [90, 33]],
    ["a 4 tap burst", [TOUCH_MS, TOUCH_MS, TOUCH_MS]],
  ];
  for (const [name, gaps] of bursts) {
    test(`${name} on Confirm confirm one card, even on a busy page`, async ({ page }) => {
      await openDemo(page, "/review");
      await tapAt(page, gaps);
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
      await page.waitForTimeout(500);
      await expect(page.locator(".rv-progress .done")).toHaveCount(1);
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
