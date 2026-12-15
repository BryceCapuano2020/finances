import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: Page) => page.locator(".rv-card").first();
const isRefund = (page: Page) =>
  card(page)
    .locator(".chip", { hasText: "Refund" })
    .count()
    .then((n) => n > 0);

for (const [width, height] of [
  [1440, 900],
  [375, 812],
] as const) {
  test.describe(`refund card at ${width}`, () => {
    test.use({ viewport: { width, height } });

    test("is shorter than a normal card and keeps Confirm and Exclude together", async ({
      page,
    }) => {
      await openDemo(page, "/review");
      expect(await isRefund(page)).toBe(true);
      const refund = await card(page).boundingBox();
      const confirm = await card(page)
        .getByRole("button", { name: /Confirm/ })
        .boundingBox();
      const exclude = await card(page)
        .getByRole("button", { name: /Exclude/ })
        .boundingBox();
      await expect(card(page).locator(".rv-pick")).toHaveCount(0);
      if (width === 1440)
        await page.screenshot({
          path: "/private/tmp/claude-501/s/004903207650/scratchpad/r10-refund-card-1440.png",
        });
      for (let i = 0; i < 60 && (await isRefund(page)); i++) await page.keyboard.press("j");
      const normal = await card(page).boundingBox();
      expect(refund?.height ?? 0).toBeLessThan((normal?.height ?? 0) - 20);
      const gap = (exclude?.x ?? 0) - ((confirm?.x ?? 0) + (confirm?.width ?? 0));
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(12);
    });
  });
}
