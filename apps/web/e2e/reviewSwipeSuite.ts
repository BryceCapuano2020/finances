import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: Page) => page.locator(".rv-card:not(.leaving)");
const reviewed = (page: Page) => page.locator(".rv-progress .done");

interface Swipe {
  dx: number;
  dy?: number;
  fromX?: number;
  hold?: boolean;
  type?: string;
}

export const swipe = (page: Page, { dx, dy = 0, fromX, hold = false, type = "touch" }: Swipe) =>
  card(page).evaluate(
    (el, s) => {
      const box = el.getBoundingClientRect();
      const x = s.fromX ?? box.x + 40;
      const y = box.y + 30;
      const fire = (name: string, step: number) =>
        el.dispatchEvent(
          new PointerEvent(name, {
            bubbles: true,
            isPrimary: true,
            pointerId: 7,
            pointerType: s.type,
            clientX: x + s.dx * step,
            clientY: y + s.dy * step,
          }),
        );
      fire("pointerdown", 0);
      for (let i = 1; i <= 8; i++) fire("pointermove", i / 8);
      if (!s.hold) fire("pointerup", 1);
    },
    { dx, dy, fromX, hold, type },
  );

const offset = (page: Page) =>
  card(page).evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);

export const defineReviewSwipeTests = () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await openDemo(page, "/review");
    await expect(card(page)).toBeVisible();
  });

  test("a swipe right confirms the card, with the same Undo", async ({ page }) => {
    const first = await card(page).locator("h2").textContent();
    await swipe(page, { dx: 200 });
    await expect(reviewed(page)).toHaveCount(1);
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(reviewed(page)).toHaveCount(0);
    await expect(card(page).locator("h2")).toHaveText(first ?? "");
  });

  test("the card follows the finger over a check mark", async ({ page }) => {
    await swipe(page, { dx: 100, hold: true });
    expect(await offset(page)).toBeCloseTo(100, 0);
    await expect(page.locator(".rv-swipe-mark")).toBeVisible();
  });

  for (const [name, move] of [
    ["a short swipe", { dx: 80 }],
    ["a vertical scroll", { dx: 12, dy: 160 }],
    ["a steep diagonal", { dx: 180, dy: 220 }],
    ["a swipe left", { dx: -200 }],
    ["a drag from the screen edge", { dx: 250, fromX: 8 }],
    ["a mouse drag", { dx: 250, type: "mouse" }],
  ] as const) {
    test(`${name} confirms nothing and leaves the card at rest`, async ({ page }) => {
      await swipe(page, move);
      await expect.poll(() => offset(page)).toBe(0);
      await expect(reviewed(page)).toHaveCount(0);
      await expect(page.locator(".toast")).toHaveCount(0);
      await expect(page.locator(".rv-swipe-mark")).toBeHidden();
    });
  }

  test("two fast swipes confirm two cards", async ({ page }) => {
    const first = await card(page).locator("h2").textContent();
    await swipe(page, { dx: 200 });
    await expect(card(page).locator("h2")).not.toHaveText(first ?? "");
    await swipe(page, { dx: 200 });
    await expect(reviewed(page)).toHaveCount(2);
  });

  test("the same card swiped twice at once is confirmed once", async ({ page }) => {
    await card(page).evaluate((el) => {
      const box = el.getBoundingClientRect();
      for (const pointerId of [7, 8])
        for (const [name, x] of [
          ["pointerdown", 40],
          ["pointermove", 240],
          ["pointerup", 240],
        ] as const)
          el.dispatchEvent(
            new PointerEvent(name, {
              bubbles: true,
              isPrimary: true,
              pointerId,
              pointerType: "touch",
              clientX: box.x + x,
              clientY: box.y + 30,
            }),
          );
    });
    await expect(reviewed(page)).toHaveCount(1);
    await page.waitForTimeout(400);
    await expect(reviewed(page)).toHaveCount(1);
  });

  test("a card replaced mid drag leaves no check mark behind", async ({ page }) => {
    await swipe(page, { dx: 100, hold: true });
    await page.keyboard.press("e");
    await expect(reviewed(page)).toHaveCount(1);
    await expect(page.locator(".rv-swipe-mark")).toBeHidden();
  });

  test("a card that left and came back mid drag is not confirmed", async ({ page }) => {
    const first = await card(page).locator("h2").textContent();
    await swipe(page, { dx: 9, hold: true });
    await page.keyboard.press("j");
    await expect(card(page).locator("h2")).not.toHaveText(first ?? "");
    await page.keyboard.press("k");
    await expect(card(page).locator("h2")).toHaveText(first ?? "");
    await card(page).evaluate((el) => {
      const clientX = el.getBoundingClientRect().x + 49;
      el.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          isPrimary: true,
          pointerId: 7,
          pointerType: "touch",
          clientX,
        }),
      );
    });
    await page.waitForTimeout(300);
    await expect(reviewed(page)).toHaveCount(0);
  });

  test("reduced motion confirms without a slide", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await swipe(page, { dx: 200, hold: true });
    expect(await offset(page)).toBe(0);
    await card(page).evaluate((el) => {
      const clientX = el.getBoundingClientRect().x + 240;
      el.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          isPrimary: true,
          pointerId: 7,
          pointerType: "touch",
          clientX,
        }),
      );
    });
    await expect(reviewed(page)).toHaveCount(1);
    await expect(page.locator(".rv-card.leaving")).toHaveCount(0);
  });
};
