import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const strip = (page: Page) => page.locator('section[aria-label="Year strip"]');
const cell = (page: Page, date: string) => strip(page).locator(`rect[data-cell="${date}"]`);
const tip = (page: Page) => page.locator('[role="tooltip"]');
const kind = (page: Page, name: string) => strip(page).getByRole("button", { name, exact: true });

test.describe("strip hover", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("sweeping down a column and across columns never clears the highlight", async ({ page }) => {
    await openDemo(page, "/spending");
    await kind(page, "Day").click();
    const first = await cell(page, "2030-12-02").boundingBox();
    const last = await cell(page, "2030-12-08").boundingBox();
    if (!first || !last) throw new Error("cells missing");
    const x = first.x + first.width / 2;
    await page.mouse.move(x, first.y + 2);
    await expect(strip(page).locator(".heat-cell.hover")).toHaveCount(1);
    for (let y = first.y + 2; y <= last.y + last.height - 2; y += 1) {
      await page.mouse.move(x, y);
      expect(await strip(page).locator(".heat-cell.hover").count()).toBe(1);
    }
    const next = await cell(page, "2030-12-09").boundingBox();
    if (!next) throw new Error("cell missing");
    const y = first.y + first.height / 2;
    for (let px = first.x + 2; px <= next.x + next.width - 2; px += 1) {
      await page.mouse.move(px, y);
      expect(await strip(page).locator(".heat-cell.hover").count()).toBe(1);
    }
  });

  test("leaving the strip clears the highlight and the tooltip", async ({ page }) => {
    await openDemo(page, "/spending");
    const box = await cell(page, "2030-12-04").boundingBox();
    if (!box) throw new Error("cell missing");
    await page.mouse.move(box.x + 3, box.y + 3);
    await expect(tip(page)).toBeVisible();
    await page.mouse.move(box.x + 3, 5);
    await expect(strip(page).locator(".heat-cell.hover")).toHaveCount(0);
    await expect(tip(page)).toHaveCount(0);
  });

  test("the tooltip names the highlighted period and hides on scroll", async ({ page }) => {
    await openDemo(page, "/spending");
    const box = await cell(page, "2030-12-04").boundingBox();
    if (!box) throw new Error("cell missing");
    await page.mouse.move(box.x + 3, box.y + 3);
    await expect(tip(page)).toHaveText("December 2030");
    await page.mouse.wheel(0, 300);
    await expect(tip(page)).toHaveCount(0);
  });

  test("a click in a gap selects the nearest cell", async ({ page }) => {
    await openDemo(page, "/spending");
    await kind(page, "Day").click();
    const box = await cell(page, "2030-12-03").boundingBox();
    if (!box) throw new Error("cell missing");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height + 1);
    await expect(page).toHaveURL(/p=day:2030-12-03/);
  });
});

test.describe("strip tap", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true });

  test("a tap in a gap selects and shows the tooltip", async ({ page }) => {
    await openDemo(page, "/spending");
    await kind(page, "Day").click();
    const box = await cell(page, "2030-12-03").boundingBox();
    if (!box) throw new Error("cell missing");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height + 1);
    await expect(page).toHaveURL(/p=day:2030-12-03/);
    await expect(tip(page)).toContainText("Dec 3");
  });
});
