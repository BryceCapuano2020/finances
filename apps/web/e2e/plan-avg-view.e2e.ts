import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const group = (page: Page, name: string) => page.locator(`section.card[aria-label="${name}"]`);
const row = (page: Page, name: string, category: string) =>
  group(page, name).locator("tbody tr").filter({ hasText: category });
const against = (page: Page, name: "Against avg month" | "Against plan") =>
  page.getByRole("button", { name, exact: true });
const tiles = (page: Page) => page.locator('section[aria-label="Budget pace"] .tile .label');

test.beforeEach(async ({ page }) => openDemo(page, "/budget"));

test("the avg view is the default and shows spent, avg month and a chip per row", async ({
  page,
}) => {
  await expect(against(page, "Against avg month")).toHaveAttribute("aria-pressed", "true");
  await expect(against(page, "Against plan")).toHaveAttribute("aria-pressed", "false");
  await expect(group(page, "Flexible").locator("thead th")).toHaveText([
    "Category",
    "Progress",
    "Spent",
    "Avg to date",
    "Vs avg",
    "On",
  ]);
  const groceries = row(page, "Flexible", "Groceries");
  await expect(groceries.locator(".bar-tick")).toHaveCount(1);
  const drift = group(page, "Flexible").locator(".plan-row .compare-chip > span[aria-hidden]");
  expect(await drift.count()).toBeGreaterThan(0);
  await expect(drift.first()).toHaveText(/^\$[\d,]+$/);
  await expect(
    group(page, "Flexible").locator(".plan-row .compare-chip svg").first(),
  ).toBeVisible();
  for (const text of await group(page, "Flexible")
    .locator(".plan-row .compare-chip")
    .allInnerTexts())
    expect(text).not.toContain("+");
  await expect(tiles(page)).toHaveText(["Flexible", "Bills remaining", "Days left"]);
});

test("nothing is red against the avg month", async ({ page }) => {
  await expect(page.locator(".plan-row .fill.bad")).toHaveCount(0);
  await expect(page.locator(".plan-row .chip.neg")).toHaveCount(0);
});

test("Against plan shows spent, plan and left, red only when over", async ({ page }) => {
  await against(page, "Against plan").click();
  await expect(group(page, "Flexible").locator("thead th")).toHaveText([
    "Category",
    "Progress",
    "Spent",
    "Plan",
    "Left",
    "On",
  ]);
  const over = page.locator(".plan-row .chip.neg");
  expect(await over.count()).toBeGreaterThan(0);
  await expect(over.first()).toHaveText(/ over$/);
  await expect(page.locator(".plan-row .plan-spill")).toHaveCount(await over.count());
  await expect(page.locator(".plan-row .fill.bad")).toHaveCount(0);
});

test("a plan is set in place with Enter, cancelled with Escape and saved on blur", async ({
  page,
}) => {
  await against(page, "Against plan").click();
  await page.getByRole("button", { name: /\d+ unused/ }).click();
  const pets = row(page, "Unused", "Pets");
  await expect(pets).not.toContainText("Avg");
  await pets.getByRole("button", { name: "Set plan for Pets" }).click();
  const input = page.getByLabel("Plan for Pets");
  await expect(input).toBeFocused();
  await page.keyboard.type("75");
  await page.keyboard.press("Escape");
  await expect(pets.getByRole("button", { name: "Set plan for Pets" })).toBeFocused();
  await pets.getByRole("button", { name: "Set plan for Pets" }).click();
  await page.keyboard.type("75");
  await page.keyboard.press("Enter");
  const value = pets.getByRole("button", { name: "Edit plan for Pets" });
  await expect(value).toHaveText("$75");
  await value.click();
  await page.keyboard.type("90");
  await page.getByRole("heading", { name: /December 2026/ }).click();
  await expect(pets.getByRole("button", { name: "Edit plan for Pets" })).toHaveText("$90");
});

test("bills list the due date, amount and a Paid check", async ({ page }) => {
  const bills = group(page, "Bills");
  await expect(bills).toContainText("Rent");
  await expect(bills.locator("tbody tr").first()).toContainText(/\$\d/);
  await expect(bills.locator(".bill-paid svg").first()).toBeVisible();
  await expect(bills.locator(".bill-paid .sr").first()).toHaveText("Paid");
  await expect(bills).not.toContainText(/\$[\d,]+ left/);
  await expect(bills.locator(".card-head")).toContainText(/\$[\d,]+ of \$[\d,]+ paid/);
});

test("non-monthly categories have their own group", async ({ page }) => {
  await expect(row(page, "Non-monthly", "Travel")).toHaveCount(1);
  await expect(row(page, "Flexible", "Travel")).toHaveCount(0);
});

test("the avg figures do not change when the plan changes", async ({ page }) => {
  const avg = row(page, "Flexible", "Groceries").locator("td").nth(2);
  const before = await avg.innerText();
  await against(page, "Against plan").click();
  await row(page, "Flexible", "Groceries")
    .getByRole("button", { name: /plan for Groceries/ })
    .click();
  await page.keyboard.type("1234");
  await page.keyboard.press("Enter");
  await against(page, "Against avg month").click();
  await expect(avg).toHaveText(before);
});

for (const view of ["Against avg month", "Against plan"] as const) {
  test(`${view} fits a phone with Edit open`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await against(page, view).click();
    await page.getByRole("button", { name: "Choose categories", exact: true }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    const cells = page.locator(".plan-row:not(.plan-head)").first().locator("th, td");
    for (const box of await cells.evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect().right),
    )) {
      expect(box).toBeLessThanOrEqual(375);
    }
  });
}

test("bills and flexible spending match the Spending screen", async ({ page }) => {
  await page.goto("/?demo#/spending");
  const hero = page.locator('section[aria-label="Spending pace"]');
  await expect(hero).toContainText("Flexible spending");
  const flexible = await hero.locator(".hero-number").innerText();
  expect(flexible).toMatch(/^[-\u2212+]?\$[\d,]+$/);
  // The gap shows in the Against view now that the strip has no chip.
  await hero.getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: "Difference only", exact: true }).check();
  const heroChip = (await hero.locator(".hero-number").innerText()).replace(/^[-+\u2212]/, "");
  await page.goto("/?demo#/budget");
  await page.locator("main h1").waitFor();
  await expect(page.locator('section[aria-label="Budget pace"] .tile').first()).toContainText(
    flexible ?? "",
  );
  await expect(
    page.locator('section[aria-label="Budget pace"] .compare-chip > span[aria-hidden]'),
  ).toHaveText(heroChip);
  await expect(group(page, "Flexible").locator(".card-head .aside")).toHaveCount(0);
  await expect(row(page, "Bills", "Rent")).toHaveCount(1);
});

test("the Bills header adds what is paid to what is left", async ({ page }) => {
  const bills = group(page, "Bills");
  const rows = bills.locator("tbody tr");
  const n = await rows.count();
  const amount = (text: string) => Number(text.replace(/[^0-9.-]/g, ""));
  let left = 0;
  for (let i = 0; i < n; i++) {
    const unpaid = (await rows.nth(i).locator(".bill-paid").count()) === 0;
    if (unpaid) left += amount(await rows.nth(i).locator("td").nth(2).innerText());
  }
  const header = await bills.locator(".card-head .aside").innerText();
  const [paid, total] = header.match(/\$[\d,]+/g)?.map(amount) ?? [];
  expect(paid).toBeGreaterThanOrEqual(0);
  expect((total ?? 0) - (paid ?? 0)).toBe(left);
});
