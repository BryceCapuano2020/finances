import { expect, test } from "@playwright/test";
import { goTo, openDemo, pick, settledText } from "./helpers.ts";

test("a payback keeps the gross row amount with a chip and the day header shows net spending", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  const charge = page.locator(".tx-block").filter({ hasText: "Gear Depot" }).first();
  await expect(charge.locator(".tx-main .num")).toContainText("$120");
  await expect(charge).toContainText("Paid back $45");
  const day = page.locator("section", { has: charge });
  const header = await settledText(day.locator(".day-head .num"));
  // A day off screen skips rendering its rows, and WebKit then reads their innerText as empty.
  await day.locator(".day-head").scrollIntoViewIfNeeded();
  await expect(day.locator(".tx-main .num").first()).toHaveText(/\d/, { useInnerText: true });
  const amounts = await day.locator(".tx-main .num").allInnerTexts();
  const cents = (t: string) =>
    Math.round(Number(t.replace(/[^0-9.]/g, "")) * 100) * (t.startsWith("+") ? -1 : 1);
  const net = amounts.map((t) => cents(t.split("\n")[0] ?? "")).reduce((a, b) => a + b, 0) - 4500;
  expect(cents(header)).toBe(Math.round(net / 100) * 100);
  await charge.locator(".tx-main").click();
  await expect(page.locator(".drawer")).toContainText("Net cost");
});

test("budget inline edit flags bad input and amounts over the limit", async ({ page }) => {
  await openDemo(page, "/budget");
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  await page.getByRole("button", { name: "Edit plan for Restaurants" }).click();
  const input = page.getByLabel("Plan for Restaurants");
  await page.keyboard.type("abc");
  await page.keyboard.press("Enter");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await input.fill("10000001");
  await page.keyboard.press("Enter");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Edit plan for Restaurants" })).toHaveText("$580");
});

test("making a rule shows a toast with Undo", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.getByRole("searchbox", { name: "Search" }).fill("Metro");
  await page.locator(".tx-main").first().click();
  await pick(page.locator(".drawer"), "Category", "Public transit");
  await page.getByRole("button", { name: /Always categorize Metro Transit/ }).click();
  const toast = page.getByRole("status");
  await expect(toast).toContainText("Rule saved");
  await toast.getByRole("button", { name: "Undo" }).last().click();
  await goTo(page, "/settings/rules");
  await expect(page.getByText("Merchant is Metro Transit")).toHaveCount(0);
});

test("accounts hides the Monarch history rows and keeps Balance visible on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openDemo(page, "/wealth");
  await expect(page.locator("main")).not.toContainText("Monarch history");
  const balance = page.locator("td.balance").first();
  const box = (await balance.boundingBox()) ?? { x: -1, width: 9999 };
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
});

test("connections shows no counters, instructions or Healthy with zero accounts", async ({
  page,
}) => {
  await openDemo(page, "/settings/connections");
  await expect(page.locator(".figures")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/\/auth|\/api/);
  const monarch = page.locator(".conn-row", { has: page.getByText("Monarch", { exact: true }) });
  await expect(monarch).not.toContainText("Healthy");
});

test("categories show readable type labels", async ({ page }) => {
  await openDemo(page, "/settings/categories");
  await expect(page.locator("tbody td").first()).toBeVisible();
  const cells = await page.locator("tbody td").allInnerTexts();
  for (const raw of ["expense", "income", "transfer", "fixed", "flexible", "non_monthly"]) {
    expect(cells).not.toContain(raw);
  }
  await expect(page.locator("tbody")).toContainText("Non-monthly");
});

test("the investments tile equals the account total", async ({ page }) => {
  await openDemo(page, "/wealth");
  const end = page
    .locator('section[aria-label="Investment performance"] .hchart-end', { hasText: "Portfolio" })
    .locator(".hchart-end-value");
  await expect(end).toContainText("$");
  const tile = (await end.textContent()) ?? "";
  const group = await settledText(
    page
      .locator("section.card", {
        has: page.getByRole("heading", { name: "Investments", exact: true }),
      })
      .locator("tfoot .balance"),
  );
  expect(tile).toBe(group);
});
