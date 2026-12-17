import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const dollars = (text: string | null | undefined): number =>
  Number((text?.match(/\$([\d,]+)/)?.[1] ?? "NaN").replace(/,/g, ""));

test.use({ viewport: { width: 1280, height: 900 } });

test("Year view month rows add up to the Flexible spent total", async ({ page }) => {
  await openDemo(page, "/spending?p=year:2030-01-01");
  const total = dollars(await page.locator(".hero-number").first().innerText());
  const rows = await page.evaluate(() =>
    Array.from(document.querySelectorAll("main button, main a"))
      .map((e) => e.getAttribute("aria-label") || "")
      .filter((s) => / 2030 \$/.test(s)),
  );
  expect(rows).toHaveLength(12);
  expect(rows.reduce((sum, r) => sum + dollars(r), 0)).toBe(total);
});
