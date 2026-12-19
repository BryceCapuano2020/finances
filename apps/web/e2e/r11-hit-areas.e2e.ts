import { expect, type Locator, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const HIT = 44;

interface Case {
  name: string;
  route: string;
  find: (page: Page) => Locator;
}

const cases: Case[] = [
  {
    name: "Month pill",
    route: "/spending",
    find: (page) => page.getByRole("button", { name: "Month", exact: true }),
  },
  {
    name: "1Y range",
    route: "/wealth",
    find: (page) => page.getByRole("button", { name: "1Y", exact: true }).first(),
  },
  {
    name: "Against avg month",
    route: "/budget",
    find: (page) => page.getByRole("button", { name: "Against avg month", exact: true }),
  },
  {
    name: "Big charges chip",
    route: "/spending/transactions",
    find: (page) => page.getByRole("button", { name: "Big charges", exact: true }),
  },
  {
    name: "Previous period",
    route: "/spending",
    find: (page) => page.getByRole("button", { name: "Previous period" }),
  },
];

const visualHeight = async (page: Page, c: Case, width: number) => {
  await page.setViewportSize({ width, height: 900 });
  await openDemo(page, c.route);
  const box = await c.find(page).boundingBox();
  return box?.height ?? 0;
};

const hitsAt = (target: Locator, dx: number, dy: number) =>
  target.evaluate(
    (el, [x, y]) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + (x ?? 0), r.top + (y ?? 0));
      return !!hit && el.contains(hit);
    },
    [dx, dy],
  );

for (const c of cases) {
  test(`${c.name} keeps its desktop height at 375 and a 44px hit area`, async ({ page }) => {
    const desktop = await visualHeight(page, c, 1440);
    const phone = await visualHeight(page, c, 375);
    expect(phone).toBe(desktop);
    const target = c.find(page);
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    const height = box?.height ?? 0;
    const width = box?.width ?? 0;
    const reach = (HIT - height) / 2;
    expect(reach).toBeGreaterThan(0);
    const midX = width / 2;
    expect(await hitsAt(target, midX, -(reach - 1))).toBe(true);
    expect(await hitsAt(target, midX, height + reach - 1)).toBe(true);
    expect(await hitsAt(target, midX, -(reach + 2))).toBe(false);
  });
}

test("a tap just outside the visual edge still lands on the pill", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await openDemo(page, "/spending");
  const week = page.getByRole("button", { name: "Week", exact: true });
  const box = await week.boundingBox();
  await page.mouse.click((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) - 6);
  await expect(week).toHaveClass(/on/);
});

test("a category panel icon button keeps its desktop size and a 44px hit area", async ({
  page,
}) => {
  const size = async (width: number) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page, "/budget");
    await page.locator("a.plan-link").first().click();
    const close = page.getByRole("complementary").getByRole("button", { name: "Close" });
    await expect(close).toBeVisible();
    // Measure a settled, on-screen button: elementFromPoint is null for points
    // outside the viewport, and the panel's entrance animation moves the button.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
          .map((a) => a.finished.catch(() => undefined)),
      ),
    );
    await close.scrollIntoViewIfNeeded();
    return { close, box: await close.boundingBox() };
  };
  const desktop = await size(1440);
  const phone = await size(375);
  expect(Math.round(phone.box?.height ?? 0)).toBe(Math.round(desktop.box?.height ?? 0));
  expect(Math.round(phone.box?.width ?? 0)).toBe(Math.round(desktop.box?.width ?? 0));
  const h = phone.box?.height ?? 0;
  expect(await hitsAt(phone.close, h / 2, -((HIT - h) / 2 - 1))).toBe(true);
});

test.describe("the review circle on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("takes taps across its whole 44px width, left edge included", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const circle = page.locator(".tx-block.unreviewed .check-btn").first();
    await circle.scrollIntoViewIfNeeded();
    const box = await circle.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    for (const dx of [1, 3, 5, 8, 20]) {
      expect(await hitsAt(circle, dx, (box?.height ?? 0) / 2), `${dx}px from the left`).toBe(true);
    }
  });
});
