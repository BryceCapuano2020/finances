import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const watchErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
};

export const defineLayoutErrorTests = (engine: "chromium" | "webkit") => {
  test.describe(engine, () => {
    test("#500 Open as page then Back raises no view-transition error", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const errors = watchErrors(page);
      await page.goto("/?demo#/spending/transactions?merchant=Harbor%20Ramen");
      await page.locator(".drawer").waitFor();
      await page.getByRole("link", { name: "Open as page" }).click();
      await expect(page.locator("main h1").first()).toHaveText("Harbor Ramen");
      await page.goBack();
      await expect(page.locator(".drawer")).toHaveCount(1);
      await page.waitForTimeout(500);
      expect(errors).toEqual([]);
    });

    test("#501 Review with a very long merchant raises no ResizeObserver error", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const errors = watchErrors(page);
      const snapshot = demoSnapshot();
      for (const t of snapshot.transactions) {
        if (!t.reviewed && !t.pending) t.merchant = "A".repeat(120);
      }
      await openLive(page, "/review", {
        "GET /api/snapshot": (r) =>
          r.fulfill({ contentType: "application/json", body: JSON.stringify(snapshot) }),
      });
      await page.locator(".rv-card").first().waitFor();
      for (let step = 0; step < 4; step++) {
        await page.keyboard.press("j");
        await page.waitForTimeout(250);
      }
      expect(errors).toEqual([]);
    });

    test("#518 opened rule editor focuses a field above the tab bar", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/?demo#/settings/rules");
      await page.getByRole("button", { name: "Edit rule 5" }).click();
      await page.waitForTimeout(400);
      const { bottom, tabTop } = await page.evaluate(() => {
        const r = (document.activeElement as HTMLElement).getBoundingClientRect();
        return {
          bottom: r.bottom,
          tabTop: document.querySelector(".tabbar")?.getBoundingClientRect().top ?? 0,
        };
      });
      expect(bottom).toBeLessThanOrEqual(tabTop);
    });
  });
};
