import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const ROUTES = [
  "/budget",
  "/spending",
  "/settings/rules",
  "/review",
  "/spending?view=cashflow",
] as const;
const SIZES = [
  { name: "1280", width: 1280, height: 800 },
  { name: "390", width: 390, height: 844 },
] as const;

for (const size of SIZES) {
  test.describe(`visible text is in the accessible name at ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    for (const route of ROUTES) {
      test(route, async ({ page }) => {
        await openDemo(page, route);
        await expect(page.locator("main")).toBeVisible();
        const results = await new AxeBuilder({ page })
          .withRules(["label-content-name-mismatch"])
          .analyze();
        expect(results.violations.flatMap((v) => v.nodes.map((n) => n.target.join(" ")))).toEqual(
          [],
        );
      });
    }
  });
}
