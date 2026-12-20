import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openDemo, ROUTES } from "./helpers.ts";

test.use({ viewport: { width: 390, height: 844 } });

const PHONE_ROUTES = [
  ...ROUTES,
  "/settings/activity",
  "/settings/display",
  "/settings/agents",
  "/spending/transactions?tx=t-sam",
  "/spending/category/groceries",
  "/spending/merchant/Harbor%20Ramen",
];

for (const route of PHONE_ROUTES) {
  test(`phone text contrast passes AA on ${route}`, async ({ page }) => {
    await openDemo(page, route);
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              document
                .getAnimations()
                .filter(
                  (a) =>
                    a.playState !== "finished" &&
                    a.effect?.getComputedTiming().iterations !== Infinity,
                ).length,
          ),
        { timeout: 10_000 },
      )
      .toBe(0);
    const { violations } = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(
      violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(" ")}: ${n.failureSummary}`)),
    ).toEqual([]);
  });
}
