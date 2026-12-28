import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const overlaps = (page: Page) =>
  page.locator(".ag-row").evaluateAll((rows) =>
    rows.flatMap((row) => {
      const boxes = [...row.children].map((cell) => {
        const rects = [cell, ...cell.querySelectorAll("*")]
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.height > 0);
        return {
          name: cell.textContent,
          left: Math.min(...rects.map((r) => r.left)),
          right: Math.max(...rects.map((r) => r.right)),
          top: Math.min(...rects.map((r) => r.top)),
          bottom: Math.max(...rects.map((r) => r.bottom)),
        };
      });
      return boxes.flatMap((a, i) =>
        boxes
          .slice(i + 1)
          .filter(
            (b) =>
              a.left < b.right - 0.5 &&
              b.left < a.right - 0.5 &&
              a.top < b.bottom - 0.5 &&
              b.top < a.bottom - 0.5,
          )
          .map((b) => `${a.name} / ${b.name}`),
      );
    }),
  );

for (const width of [390, 1024, 1100, 1180, 1181, 1280, 1366, 1440])
  test(`no boxes in an agent row overlap at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openDemo(page, "/settings/agents");
    await expect(page.locator(".ag-row").first()).toBeVisible();
    expect(await overlaps(page)).toEqual([]);
  });
