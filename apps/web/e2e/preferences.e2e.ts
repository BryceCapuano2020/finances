import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const CENTS = /\$[\d,]+\.\d\d/;
const showCents = (page: Page) => page.getByRole("switch", { name: "Show cents" });
const flip = (page: Page) => page.locator("label.switch", { hasText: "Show cents" }).click();
const txAmounts = (page: Page) => page.locator(".tx-main .num");
const planAmounts = (page: Page) => page.locator('section.card[aria-label="Flexible"] tbody .num');

const planChange = (page: Page) =>
  page.locator(".act-batch", { hasText: "Groceries" }).filter({ hasText: "$400" }).last();

const expectWhole = async (page: Page) => {
  await goTo(page, "/settings/activity");
  await expect(planChange(page)).toBeVisible();
  await expect(planChange(page)).not.toContainText(CENTS);
  await goTo(page, "/spending/transactions");
  await expect(txAmounts(page).first()).toBeVisible();
  for (const text of await txAmounts(page).allInnerTexts()) expect(text).not.toMatch(CENTS);
  await goTo(page, "/plan");
  await expect(planAmounts(page).first()).toBeVisible();
  for (const text of await planAmounts(page).allInnerTexts()) expect(text).not.toMatch(CENTS);
};

const expectCents = async (page: Page) => {
  await goTo(page, "/settings/activity");
  await expect(planChange(page)).toContainText("$400.00");
  await goTo(page, "/spending/transactions");
  await expect(txAmounts(page).first()).toHaveText(CENTS);
  await goTo(page, "/plan");
  await expect(planAmounts(page).filter({ hasText: CENTS }).first()).toBeVisible();
};

test("amounts show whole dollars until Show cents is on, and Undo turns it off", async ({
  page,
}) => {
  await openDemo(page, "/settings/connections");
  await expect(showCents(page)).not.toBeChecked();
  await expectWhole(page);

  await goTo(page, "/settings/connections");
  await flip(page);
  await expect(showCents(page)).toBeChecked();
  await expect(page.getByRole("status")).toContainText("Cents shown");
  await expectCents(page);

  await page.reload();
  await page.locator("main h1").waitFor();
  await expectCents(page);

  await goTo(page, "/settings/connections");
  await flip(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(showCents(page)).toBeChecked();
  await flip(page);
  await expect(showCents(page)).not.toBeChecked();
  await expectWhole(page);
});

test("Show cents saves through the preferences endpoint", async ({ page }) => {
  const patches: unknown[] = [];
  let saved: Record<string, unknown> = {};
  await openLive(page, "/settings/connections", {
    "GET /api/snapshot": (r) =>
      r.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ ...demoSnapshot(), preferences: saved }),
      }),
    "PATCH /api/preferences": async (r) => {
      patches.push(r.request().postDataJSON());
      saved = { ...saved, ...r.request().postDataJSON() };
      await respond(200, { preferences: [] })(r);
    },
  });
  await flip(page);
  await expect.poll(() => patches).toEqual([{ showCents: true }]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => patches).toEqual([{ showCents: true }, { showCents: false }]);
  await expect(showCents(page)).not.toBeChecked();
});

test("the Plan comparison is a saved preference", async ({ page }) => {
  await openDemo(page, "/plan");
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  await page.reload();
  await page.locator("main h1").waitFor();
  await expect(page.getByRole("button", { name: "Against plan", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await page.evaluate(() => localStorage.getItem("plan-compare"))).toBeNull();
});
