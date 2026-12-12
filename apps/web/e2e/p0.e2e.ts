import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick, settledText } from "./helpers.ts";

const rowDates = async (page: Page) =>
  page
    .locator('section[aria-label="Transactions"] li[data-date]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-date") ?? ""));

test("dashboard recent transactions are newest first and carry no NEW badge", async ({ page }) => {
  await openDemo(page, "/");
  const dates = (await rowDates(page)).map((d) => Date.parse(d));
  expect(dates.length).toBeGreaterThan(3);
  expect(dates).toEqual([...dates].sort((a, b) => b - a));
  await expect(page.locator("main")).not.toContainText(/\bNEW\b/);
});

test("a payback keeps the gross row amount with a chip and the day total agrees", async ({
  page,
}) => {
  await openDemo(page, "/transactions");
  const charge = page.locator(".tx-block").filter({ hasText: "Harbor Ramen Group" }).first();
  await page
    .locator(".tx-block")
    .filter({ hasText: "Sam Rivera" })
    .first()
    .getByRole("button", { name: /Confirm/ })
    .click();
  await expect(charge.locator(".tx-main .num")).toHaveText("-$80.00");
  await expect(charge).toContainText("Paid back $30");
  const day = page.locator("section", { has: charge });
  const header = await settledText(day.locator(".day-head .num"));
  await expect(day.locator(".tx-main .num").first()).toBeVisible();
  const amounts = await day.locator(".tx-main .num").allInnerTexts();
  const cents = (t: string) =>
    Math.round(Number(t.replace(/[^0-9.-]/g, "").replace("−", "-")) * 100);
  expect(cents(header)).toBe(amounts.map(cents).reduce((a, b) => a + b, 0));
  await charge.locator(".tx-main").click();
  await expect(page.locator(".drawer")).toContainText("Net cost");
});

test("budget inline edit flags bad input and clamps large amounts", async ({ page }) => {
  await openDemo(page, "/budget");
  const input = page.getByLabel("Budget for Rent", { exact: true });
  await input.click();
  await page.keyboard.type("abc");
  await page.keyboard.press("Enter");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toHaveValue("$2,000");
  await input.click();
  await page.keyboard.type("9999999");
  await page.keyboard.press("Enter");
  await expect(input).toHaveValue("$100,000");
});

test("making a rule shows a toast with Undo", async ({ page }) => {
  await openDemo(page, "/transactions");
  await page.getByLabel("Search").fill("Metro");
  await page.locator(".tx-main").first().click();
  await pick(page.locator(".drawer"), "Category", "Public transit");
  await page.getByRole("button", { name: /Always categorize Metro Transit/ }).click();
  const toast = page.getByRole("status");
  await expect(toast).toContainText(/Rule saved\. \d+ updated\./);
  await toast.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("link", { name: "Rules" }).click();
  await expect(page.getByText("Merchant is Metro Transit")).toHaveCount(0);
});

test("accounts hides the Monarch history rows and keeps Balance visible on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openDemo(page, "/accounts");
  await expect(page.locator("main")).not.toContainText("Monarch history");
  const balance = page.locator("td.balance").first();
  const box = (await balance.boundingBox()) ?? { x: -1, width: 9999 };
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
});

test("connections shows no counters, instructions or Healthy with zero accounts", async ({
  page,
}) => {
  await openDemo(page, "/connections");
  await expect(page.locator(".figures")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/\/auth|\/api/);
  const monarch = page.locator("section", { has: page.getByRole("heading", { name: "Monarch" }) });
  await expect(monarch).not.toContainText("Healthy");
});

test("categories show readable type labels", async ({ page }) => {
  await openDemo(page, "/categories");
  await expect(page.locator("tbody td").first()).toBeVisible();
  const cells = await page.locator("tbody td").allInnerTexts();
  for (const raw of ["expense", "income", "transfer", "fixed", "flexible", "non_monthly"]) {
    expect(cells).not.toContain(raw);
  }
  await expect(page.locator("tbody")).toContainText("Non-monthly");
});

test("rules say 1 match, not 1 matches", async ({ page }) => {
  await openDemo(page, "/rules");
  await expect(page.locator("main")).not.toContainText(/\b1 matches\b/);
  await expect(page.locator("main")).toContainText(/\d+ match(es)?/);
});

test("the investments tile equals the account total and budget and cash flow agree", async ({
  page,
}) => {
  await openDemo(page, "/accounts");
  const tile = await settledText(
    page
      .locator('section[aria-label="Investment performance"] .tile')
      .filter({ hasText: "Portfolio value" })
      .locator(".value"),
  );
  const group = await settledText(
    page
      .locator("section.card", { has: page.getByRole("heading", { name: "Investments" }) })
      .last()
      .locator(".card-head .num"),
  );
  expect(tile).toBe(group);

  await page.getByRole("link", { name: "Budget" }).click();
  const saved = await settledText(
    page.locator('section[aria-label="Savings"] .tile').first().locator(".value"),
  );
  await page.getByRole("link", { name: "Cash flow" }).click();
  const net = await settledText(
    page.locator(".tile").filter({ hasText: "Net" }).first().locator(".value"),
  );
  const digits = (t: string) => t.replace(/[^0-9]/g, "");
  expect(digits(net)).toBe(digits(saved));
});
