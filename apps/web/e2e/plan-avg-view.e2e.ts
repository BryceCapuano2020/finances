import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const group = (page: Page, name: string) => page.locator(`section.card[aria-label="${name}"]`);
const row = (page: Page, name: string, category: string) =>
  group(page, name).locator("tbody tr").filter({ hasText: category });
const against = (page: Page, name: "Against avg month" | "Against plan") =>
  page.getByRole("button", { name, exact: true });
const tiles = (page: Page) => page.locator('section[aria-label="Budget pace"] .tile .label');

test.beforeEach(async ({ page }) => openDemo(page, "/plan"));

test("the avg view is the default and shows spent, avg month and a chip per row", async ({
  page,
}) => {
  await expect(against(page, "Against avg month")).toHaveAttribute("aria-pressed", "true");
  await expect(against(page, "Against plan")).toHaveAttribute("aria-pressed", "false");
  await expect(group(page, "Flexible").locator("thead th")).toHaveText([
    "Category",
    "Progress",
    "Spent",
    "Avg month",
    "Vs avg",
  ]);
  const groceries = row(page, "Flexible", "Groceries");
  await expect(groceries.locator(".bar-tick")).toHaveCount(1);
  await expect(groceries.locator("td").nth(3).locator(".chip")).toHaveText(/\$\d|Even/);
  await expect(tiles(page)).toHaveText(["Flexible", "Bills left", "Days left"]);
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
  ]);
  await expect(tiles(page)).toHaveText(["Flexible left", "Bills left", "Days left"]);
  const over = page.locator(".plan-row .chip.neg");
  expect(await over.count()).toBeGreaterThan(0);
  await expect(over.first()).toHaveText(/ over$/);
  await expect(page.locator(".plan-row .fill.bad")).toHaveCount(await over.count());
});

test("a plan is set in place with Enter, cancelled with Escape and saved on blur", async ({
  page,
}) => {
  await against(page, "Against plan").click();
  await page.getByRole("switch", { name: "Show unused" }).setChecked(true, { force: true });
  const pets = row(page, "Flexible", "Pets");
  await expect(pets).toContainText("Avg");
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
  await expect(pets).toContainText("$75 left");
  await value.click();
  await page.keyboard.type("90");
  await page.getByRole("heading", { name: /December 2030/ }).click();
  await expect(pets.getByRole("button", { name: "Edit plan for Pets" })).toHaveText("$90");
});

test("bills list the due date, amount and a Paid chip or days until due", async ({ page }) => {
  const bills = group(page, "Bills");
  await expect(bills).toContainText("Rent");
  await expect(bills.locator("tbody tr").first()).toContainText(/\$\d/);
  await expect(bills.locator(".chip.pos").first()).toHaveText("Paid");
  await expect(bills).toContainText(/In \d+ days?/);
  await expect(bills.locator(".card-head")).toContainText(/\$[\d,]+ of \$[\d,]+ paid/);
});

test("non-monthly categories have their own group", async ({ page }) => {
  await expect(row(page, "Non-monthly", "Insurance")).toHaveCount(1);
  await expect(row(page, "Flexible", "Insurance")).toHaveCount(0);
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
    await page.getByRole("button", { name: "Edit", exact: true }).click();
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
  await expect(hero).toContainText("Flexible spent");
  const text = (await hero.innerText()).replace(/\s+/g, " ");
  const flexible = text.match(/Flexible spent\s*(-?\$[\d,]+)/)?.[1];
  const projected = text.match(/Projected flexible\s*(\$[\d,]+)/)?.[1];
  const paid = text.match(/Bills paid\s*(\$[\d,]+) of (\$[\d,]+)/);
  expect(flexible).toBeTruthy();
  expect(paid).toBeTruthy();
  expect(projected).toBeTruthy();
  await page.goto("/?demo#/plan");
  await page.locator("main h1").waitFor();
  await expect(page.locator('section[aria-label="Budget pace"] .tile').first()).toContainText(
    flexible ?? "",
  );
  await expect(page.locator('section[aria-label="Budget pace"]')).toContainText(
    `Projected flexible ${projected}`,
  );
  await expect(group(page, "Flexible").locator(".card-head .aside")).toContainText(
    `${flexible} of avg`,
  );
  await expect(group(page, "Bills").locator(".card-head .aside")).toHaveText(
    `${paid?.[1]} of ${paid?.[2]} paid`,
  );
  await expect(row(page, "Bills", "Rent")).toHaveCount(1);
});

test("the Bills header equals the sum of the Paid rows and of all rows", async ({ page }) => {
  const bills = group(page, "Bills");
  const rows = bills.locator("tbody tr");
  const n = await rows.count();
  let paid = 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const cents = Number(
      (await rows.nth(i).locator("td").nth(2).innerText()).replace(/[^0-9.-]/g, ""),
    );
    total += cents;
    if (await rows.nth(i).locator(".chip.pos").count()) paid += cents;
  }
  const money = (v: number) => `$${v.toLocaleString("en-US")}`;
  await expect(bills.locator(".card-head .aside")).toHaveText(
    `${money(paid)} of ${money(total)} paid`,
  );
});
