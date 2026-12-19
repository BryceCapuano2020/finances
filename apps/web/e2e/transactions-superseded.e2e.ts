import { expect, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const LATENCY_MS = 1500;

declare global {
  interface Window {
    __listAborts: number;
  }
}

test("a filter change cancels the list request it replaces (#635)", async ({ page }) => {
  await page.addInitScript(() => {
    window.__listAborts = 0;
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (String(input).startsWith("/api/transactions"))
        init?.signal?.addEventListener("abort", () => {
          window.__listAborts += 1;
        });
      return real(input, init);
    };
  });
  await openLive(page, "/spending/transactions");
  await page.route("**/api/transactions*", async (r) => {
    await new Promise((done) => setTimeout(done, LATENCY_MS));
    await r.fallback().catch(() => undefined);
  });
  await page.reload();
  await page.locator(".tx-block").first().waitFor();
  const before = await page.evaluate(() => window.__listAborts);
  const chip = page.locator(".chips .chip", { hasText: "Big charges" });
  await chip.click();
  await chip.click();
  await chip.click();
  await expect.poll(() => page.evaluate((from) => window.__listAborts - from, before)).toBe(2);
  await expect(page.locator(".tx-block").first()).toBeVisible();
});
