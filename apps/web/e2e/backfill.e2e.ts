import { expect, type Page, test } from "@playwright/test";
import { openDemo, settledText } from "./helpers.ts";

const toggle = (page: Page) =>
  page.getByRole("switch", { name: /Include accounts before they connected/ });
const line = (page: Page) =>
  page.locator('[aria-label="Net worth"] .hchart-line').getAttribute("d");

const chartEnd = async (page: Page): Promise<string> => {
  await page.locator('[aria-label="Net worth"] .hchart svg').scrollIntoViewIfNeeded();
  const box = (await page.locator('[aria-label="Net worth"] .hchart svg').boundingBox())!;
  await page.mouse.move(box.x + box.width - 8, box.y + 60);
  const text = await settledText(page.locator('[aria-label="Net worth"] .hchart-tip strong'));
  await page.mouse.move(0, 0);
  return text;
};

const tileValue = (page: Page): Promise<string> =>
  settledText(page.locator(".tile").filter({ hasText: "Net worth" }).locator(".value"));

for (const route of ["/spending?view=networth", "/wealth"]) {
  test.describe(`backfill toggle on ${route}`, () => {
    test("is on by default and changes the series", async ({ page }) => {
      await openDemo(page, route);
      await page
        .locator('[aria-label="Net worth"]')
        .getByRole("button", { name: "ALL", exact: true })
        .click();
      await expect(toggle(page)).toBeChecked();
      const withBackfill = await line(page);
      await toggle(page).setChecked(false, { force: true });
      await expect(toggle(page)).not.toBeChecked();
      await expect.poll(() => line(page)).not.toBe(withBackfill);
    });

    test("is remembered across a reload", async ({ page }) => {
      await openDemo(page, route);
      await toggle(page).setChecked(false, { force: true });
      await page.reload();
      await page.locator("main").waitFor();
      await expect(toggle(page)).not.toBeChecked();
    });
  });
}

test("the tile equals the chart end both ways", async ({ page }) => {
  await openDemo(page, "/spending?view=networth");
  for (const on of [true, false]) {
    await toggle(page).setChecked(on, { force: true });
    await expect(toggle(page)).toBeChecked({ checked: on });
    await expect.poll(() => chartEnd(page)).toBe(await tileValue(page));
  }
});
