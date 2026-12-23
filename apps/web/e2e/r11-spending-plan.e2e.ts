import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const swap = (page: import("@playwright/test").Page) => page.locator(".swap").first();
const mark = (page: import("@playwright/test").Page) =>
  swap(page).evaluate((el) => {
    el.setAttribute("data-mark", "old");
  });

test("Plan month arrows replace the content so bars start at their final width", async ({
  page,
}) => {
  await openDemo(page, "/budget");
  await mark(page);
  await page.getByRole("button", { name: "Previous period" }).click();
  await expect(page.getByRole("heading", { name: /November 2026/ })).toBeVisible();
  await expect(swap(page)).not.toHaveAttribute("data-mark", "old");
  await mark(page);
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  await expect(swap(page)).not.toHaveAttribute("data-mark", "old");
});

test("Spending periods swap the content in one wrapper", async ({ page }) => {
  await openDemo(page, "/spending");
  await mark(page);
  await page.getByRole("button", { name: "Previous period" }).click();
  await expect(swap(page)).not.toHaveAttribute("data-mark", "old");
});

test("the calendar keeps six weeks so the page does not jump between months", async ({ page }) => {
  await openDemo(page, "/spending");
  const grid = page.locator(".cal-grid");
  const heights = new Set<number>();
  for (let i = 0; i < 6; i++) {
    heights.add(Math.round((await grid.boundingBox())?.height ?? 0));
    await page.getByRole("button", { name: "Previous period" }).click();
    await expect(grid).toBeVisible();
  }
  expect(heights.size).toBe(1);
});

test("chart tooltips keep one height across days that show the same rows", async ({ page }) => {
  await openDemo(page, "/spending");
  const plot = page.locator(".spend-plot");
  await plot.scrollIntoViewIfNeeded();
  const box = (await plot.boundingBox())!;
  const tip = page.getByTestId("spend-tip");
  const heightsAt = async (points: number[]) => {
    const heights = new Set<number>();
    for (const at of points) {
      await page.mouse.move(box.x + box.width * at, box.y + box.height / 2);
      await expect(tip).toBeVisible();
      heights.add(Math.round((await tip.boundingBox())?.height ?? 0));
    }
    return heights.size;
  };
  expect(await heightsAt([0.05, 0.15, 0.25])).toBe(1);
  expect(await heightsAt([0.6, 0.75, 0.9])).toBe(1);
});

test("Breakdown expanders open together and keep their rows in place", async ({ page }) => {
  await openDemo(page, "/spending");
  const more = page.locator("section.breakdown button.more");
  const count = await more.count();
  const open = page.locator("section.breakdown .reveal[data-open='true']");
  for (let i = 0; i < count; i++) {
    await more.nth(i).click();
    // An opening row pushes the buttons below it, and a button that moves mid-press gets no click.
    await expect(open).toHaveCount(i + 1);
    await page
      .locator("section.breakdown")
      .evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  }
  for (let i = 0; i < count; i++)
    await expect(more.nth(i)).toHaveAttribute("aria-expanded", "true");
  await more.first().click();
  await expect(more.first()).toHaveAttribute("aria-expanded", "false");
  await expect(open).toHaveCount(count - 1);
});

test("hovering a category in the Spending breakdown shows a 12 month trend", async ({ page }) => {
  await openDemo(page, "/spending");
  const name = page.locator("section.breakdown a.name").first();
  await name.scrollIntoViewIfNeeded();
  await name.hover();
  const tip = page.getByRole("tooltip").filter({ hasText: "12 months" });
  await expect(tip).toBeVisible();
  await expect(tip.getByRole("img", { name: /spending, 12 months/ })).toBeVisible();
  await expect(tip).toContainText("Avg month");
  const row = (await name.locator("xpath=ancestor::li").boundingBox())!;
  expect((await tip.boundingBox())!.y).toBeGreaterThanOrEqual(row.y + row.height - 1);
  await page.mouse.move(2, 2);
  await expect(tip).toHaveCount(0);
});

test("focusing a category in Plan shows the trend and each unused row names its type for screen readers", async ({
  page,
}) => {
  await openDemo(page, "/budget");
  await page.locator("a.plan-link").first().focus();
  await expect(page.getByRole("tooltip").filter({ hasText: "12 months" })).toBeVisible();
  await page.getByRole("button", { name: /\d+ unused/ }).click();
  const rows = page.locator('section.card[aria-label="Unused"] tbody tr');
  const n = await rows.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    await expect(rows.nth(i).locator("svg.lucide-activity, svg.lucide-lock")).toHaveCount(0);
    await expect(rows.nth(i).locator("th .sr")).toHaveText(/^, (fixed|flexible|non-monthly)$/);
  }
});

test("Plan rows share one height in each view on a phone, except rows with a rollover line (check 1)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openDemo(page, "/budget");
  const rows = page.locator('section.card[aria-label="Flexible"] tbody tr:not(:has(.plan-roll))');
  const heights = () =>
    rows.evaluateAll((els) =>
      Object.fromEntries(
        els.map((e) => [
          e.querySelector("th")?.textContent,
          Math.round(e.getBoundingClientRect().height),
        ]),
      ),
    );
  expect(new Set(Object.values(await heights())).size).toBe(1);
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  await expect(page.getByRole("button", { name: /plan for/ }).first()).toBeVisible();
  expect(new Set(Object.values(await heights())).size).toBe(1);
});
