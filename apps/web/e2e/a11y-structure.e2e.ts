import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const RULES = ["nested-interactive", "scrollable-region-focusable"];

const violationsOf = async (page: import("@playwright/test").Page) => {
  const { violations } = await new AxeBuilder({ page }).withRules(RULES).analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(" ")}`));
};

for (const size of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test("Rules has no interactive control nested in another", async ({ page }) => {
      await openDemo(page, "/settings/rules");
      await expect(page.getByRole("button", { name: "Clean up" })).toBeVisible();
      expect(await violationsOf(page)).toEqual([]);
    });

    test("the shortcut sheet scroll region is keyboard focusable", async ({ page }) => {
      await openDemo(page, "/settings/rules");
      await page.keyboard.press("?");
      await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
      expect(await violationsOf(page)).toEqual([]);
    });
  });
}
