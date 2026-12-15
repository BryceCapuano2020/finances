import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const shot = (name: string) =>
  `/private/tmp/claude-501/s/004903207650/scratchpad/r10-a6-${name}.png`;

test("rules that match nothing carry a flag icon, others do not", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, "/settings/rules");
  await page.locator(".rules-unused summary").click();
  const flagged = page.locator("[data-rule]:has(.rule-flag)");
  await expect(flagged).toHaveCount(2);
  await expect(page.locator(".rules-unused [data-rule]:has(.rule-flag)")).toHaveCount(2);
  await expect(page.getByRole("img", { name: "Matches nothing" })).toHaveCount(2);
  await expect(page.locator(".rules-main .rule-flag")).toHaveCount(0);
  await page.screenshot({ path: shot("1440") });
});

test("selecting a rule previews its matching transactions", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await page.locator("[data-rule='rule2'] .rule-open").click();
  const preview = page.locator(".rule-preview");
  await expect(preview.locator(".rule-preview-count")).toContainText("transaction");
  await expect(preview.locator(".rule-preview-row").first()).toContainText("Coffee");
});

test("the transaction detail shows the rule that set the category and links to it", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-main", { hasText: "Bluebird Coffee" }).first().click();
  const source = page.locator(".drawer .panel-rule");
  await expect(source).toContainText("Set by rule");
  await expect(source).toContainText("Coffee");
  await page.screenshot({ path: shot("source-1440") });
  await source.click();
  await expect(page).toHaveURL(/settings\/rules\?rule=rule2/);
  await expect(page.getByRole("complementary", { name: "Edit rule" })).toBeVisible();
});

test("rules flag and sources fit at 375", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openDemo(page, "/settings/rules");
  await page.locator(".rules-unused summary").click();
  await expect(page.locator(".rule-flag").first()).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: shot("375") });
});
