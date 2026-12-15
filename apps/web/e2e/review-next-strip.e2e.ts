import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const items = (page: Page) =>
  page
    .locator(".rv-next .rv-queue-row")
    .evaluateAll((els) =>
      els.reduce(
        (sum, el) => sum + Number(el.querySelector(".rv-chip.num")?.textContent?.slice(1) ?? 1),
        0,
      ),
    );

const names = (page: Page) => page.locator(".rv-next .rv-queue-row .rv-name").allInnerTexts();

test("Next is a left to right strip that never grows when advancing without acting", async ({
  page,
}) => {
  await openDemo(page, "/review");
  const rows = page.locator(".rv-next .rv-queue-row");
  await expect(rows.first()).toBeVisible();
  const boxes = await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
  expect(boxes.length).toBeGreaterThan(1);
  for (const box of boxes) expect(box.y).toBe(boxes[0]?.y);
  expect(boxes[1]?.x).toBeGreaterThan(boxes[0]?.x ?? 0);
  expect(await items(page)).toBe(4);
  const height = (await page.locator(".rv-next").boundingBox())?.height;
  for (let i = 0; i < 3; i++) {
    const target = (await names(page))[0];
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".rv-card h2").first()).toHaveText(target ?? "");
    expect(await items(page)).toBe(4);
    expect((await page.locator(".rv-next").boundingBox())?.height).toBe(height);
    expect(await names(page)).not.toContain(target);
  }
});
