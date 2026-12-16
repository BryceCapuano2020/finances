import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("non-monthly money in is green and the header has no avg of zero", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, "/budget");
  const group = page.locator("section", {
    has: page.getByRole("heading", { name: "Non-monthly" }),
  });
  const spent = group.locator("tbody tr", { hasText: "Travel" }).locator("td.num").first();
  await expect(spent).toHaveText(/^\+\$/);
  await expect(spent).toHaveClass(/\bpos\b/);
  await expect(group).not.toContainText("of avg $0");
});

test("the sinking fund target looks like a plain cell until hovered", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, "/budget");
  const target = page.locator(".fund-grid td.target .cell-input").first();
  await target.scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  const bg = () => target.evaluate((el) => getComputedStyle(el).backgroundColor);
  const border = () => target.evaluate((el) => getComputedStyle(el).borderTopColor);
  await expect.poll(bg).toBe("rgba(0, 0, 0, 0)");
  await expect.poll(border).toBe("rgba(0, 0, 0, 0)");
  await target.hover();
  await expect.poll(bg).not.toBe("rgba(0, 0, 0, 0)");
});
