import { expect, type Page, test } from "@playwright/test";
import { openDemo, openTransactionRows } from "./helpers.ts";

test.use({ reducedMotion: "reduce" });

const count = async (page: Page) =>
  Number(await page.locator("[data-rule='rule1'] .rule-matches").innerText());

test("the matches in the Rules list open the rule, which edits and goes back", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const listed = await count(page);
  await page.locator("[data-rule='rule1'] a.rule-matches").click();
  await expect(page).toHaveURL(/#\/settings\/rules\/view\/rule1$/);
  await expect(page.locator(".obj-figure .label")).toHaveText("Matches");
  await expect(page.locator(".obj-figure .value")).toHaveText(String(listed));
  await expect(page.locator(".year-bar")).toHaveCount(12);
  const rows = page.locator("[data-rule-transactions] [data-tx-id]");
  await expect
    .poll(async () => {
      await rows.last().scrollIntoViewIfNeeded();
      return rows.count();
    })
    .toBe(listed);
  await page.locator("[data-obj-edit]").click();
  await expect(page.locator(".rules-editor")).toBeVisible();
  await page.goBack();
  await page.locator(".obj-back").click();
  await expect(page).toHaveURL(/#\/settings\/rules$/);
});

test("the rule behind a category opens its page", async ({ page }) => {
  await openTransactionRows(page);
  await page.locator(".tx-block", { hasText: "Ironworks Gym" }).first().locator(".tx-main").click();
  await page.locator("[data-rule-source]").click();
  await expect(page).toHaveURL(/#\/settings\/rules\/view\//);
  await expect(page.locator("[data-rule-transactions] [data-tx-id]").first()).toBeVisible();
});

test("a rule that is gone", async ({ page }) => {
  await openDemo(page, "/settings/rules/view/gone");
  await expect(page.locator("h1")).toHaveText("Rule not found");
});
