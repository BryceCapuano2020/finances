import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

for (const width of [390, 768, 1280]) {
  test(`the Display switches keep apart at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page, "/settings/display");
    await expect(page.getByRole("switch", { name: "Gap shading" })).toBeAttached();
    const boxes = await page.locator("label.switch").evaluateAll((labels) =>
      labels.map((label) => {
        const { left, right, top, bottom } = label.getBoundingClientRect();
        return { name: label.textContent, left, right, top, bottom };
      }),
    );
    const close = boxes.flatMap((a, i) =>
      boxes.slice(i + 1).flatMap((b) => {
        const x = Math.max(0, b.left - a.right, a.left - b.right);
        const y = Math.max(0, b.top - a.bottom, a.top - b.bottom);
        const distance = Math.hypot(x, y);
        return distance < 12 ? [`${a.name} and ${b.name}: ${distance}`] : [];
      }),
    );
    expect(close).toEqual([]);
  });
}
