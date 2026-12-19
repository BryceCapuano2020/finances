import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

export const defineWealthTouchTests = () => {
  for (const width of [1024, 1366]) {
    test.describe(`touch at ${width}`, () => {
      test.use({ hasTouch: true, viewport: { width, height: 800 } });

      test(`#615 Rename and Hide are visible 44px targets on a coarse pointer at ${width}`, async ({
        page,
      }) => {
        await openDemo(page, "/wealth");
        expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
        const row = page.locator(".accounts-grid tbody tr").first();
        for (const name of [/^Rename /, /^Hide /]) {
          const button = row.getByRole("button", { name });
          await expect(button).toBeVisible();
          await expect(button).toHaveCSS("opacity", "1");
          const box = await button.boundingBox();
          expect(box?.width).toBeGreaterThanOrEqual(44);
          expect(box?.height).toBeGreaterThanOrEqual(44);
        }
      });
    });
  }

  test.describe("keyboard on a fine pointer", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("#615 the actions stay reachable by keyboard", async ({ page }) => {
      await openDemo(page, "/wealth");
      const rename = page
        .locator(".accounts-grid tbody tr")
        .first()
        .getByRole("button", {
          name: /^Rename /,
        });
      await rename.focus();
      await expect(rename).toBeFocused();
      await expect(rename).toHaveCSS("opacity", "1");
    });
  });

  test.describe("phone", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("#616 the account table keeps its column headers in the accessibility tree", async ({
      page,
    }) => {
      await openDemo(page, "/wealth");
      const table = page.locator(".accounts-grid").first();
      const headers = table.getByRole("columnheader");
      expect(await headers.count()).toBeGreaterThan(1);
      await expect(table.getByRole("columnheader", { name: "Balance" })).toHaveCount(1);
      // visually hidden, not display none, and the card layout is kept
      const box = await table.locator("thead").boundingBox();
      expect(!box || (box.width <= 1 && box.height <= 1)).toBe(true);
      await expect(table.locator("tbody tr").first()).toHaveCSS("display", "grid");
    });

    test("#617 Cancel on the split editor returns focus to Split", async ({ page }) => {
      await openDemo(page, "/spending");
      await page.evaluate(() => {
        location.hash = "#/spending/transactions";
      });
      await page.getByRole("heading", { name: "Transactions" }).waitFor();
      await page.locator("[data-tx-open]").first().focus();
      await page.keyboard.press("Enter");
      const drawer = page.locator(".drawer");
      await drawer.waitFor();
      const split = drawer.getByRole("button", { name: "Split", exact: true });
      await split.focus();
      await page.keyboard.press("Enter");
      const cancel = drawer.getByRole("button", { name: "Cancel" });
      await cancel.focus();
      await page.keyboard.press("Enter");
      await expect(cancel).toHaveCount(0);
      await expect(split).toBeFocused();
      await expect(drawer).toBeVisible();
    });
  });
};
