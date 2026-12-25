import { demoSnapshot } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openDemo, openTransactionRows } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ reducedMotion: "reduce" });

const count = async (page: Page) =>
  Number(await page.locator("[data-rule='rule1'] .rule-matches").innerText());

test("the matches in the Rules list open the rule, which edits and goes back", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const listed = await count(page);
  await page.locator("[data-rule='rule1'] a.rule-matches").click();
  await expect(page).toHaveURL(/#\/settings\/rules\/view\/rule1$/);
  await expect(page.locator(".obj-figure .label")).toHaveText(
    /^Matches since [A-Z][a-z]{2} \d{4}$/,
  );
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

test("delete goes back to Rules, and Undo saves each rule once in its old place", async ({
  page,
}) => {
  const snapshot = demoSnapshot();
  const ids = snapshot.rules.map((r) => r.id);
  const sent: string[][] = [];
  await openLive(page, "/settings/rules/view/rule2", {
    "GET /api/snapshot": respond(200, snapshot),
    "DELETE /api/rules/rule2": respond(200),
    "POST /api/rules": respond(201, {
      ...snapshot.rules.find((r) => r.id === "rule2"),
      id: "made",
    }),
    "PUT /api/rules/order": async (r) => {
      sent.push(r.request().postDataJSON().ids);
      await r.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    },
  });
  await page.locator(".obj-delete").click();
  await expect(page).toHaveURL(/#\/settings\/rules$/);
  await expect(page.locator('[data-rule="rule2"]')).toHaveCount(0);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator('[data-rule="made"]')).toHaveCount(1);
  await expect.poll(() => sent.at(-1)).toEqual(ids.map((id) => (id === "rule2" ? "made" : id)));
});

test("a rule with no matches shows no empty chart", async ({ page }) => {
  await openDemo(page, "/settings/rules/view/rule5");
  await expect(page.locator(".obj-figure .value")).toHaveText("0");
  await expect(page.locator("[data-rule-transactions]")).toHaveText("None");
  await expect(page.locator(".year-bar, .obj-swatch.avg")).toHaveCount(0);
});
