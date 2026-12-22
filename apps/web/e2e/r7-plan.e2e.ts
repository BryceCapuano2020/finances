import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const JAN = "/budget?p=month:2027-01-01";
const NOV = "/budget?p=month:2026-11-01";
const group = (page: Page, name: string) => page.locator(`section.card[aria-label="${name}"]`);
const row = (page: Page, name: string, category: string) =>
  group(page, name).locator("tbody tr").filter({ hasText: category });
const againstPlan = (page: Page) =>
  page.getByRole("button", { name: "Against plan", exact: true }).click();
const tile = (page: Page, label: string) =>
  page.locator('section[aria-label="Budget pace"] .tile').filter({ hasText: label });

test("Bills left on Plan matches Overview in every month", async ({ page }) => {
  for (const [plan, spending] of [
    ["/budget", "/spending"],
    [JAN, "/spending?p=month:2027-01-01"],
  ] as const) {
    await openDemo(page, plan);
    const onPlan = await tile(page, "Bills left").locator(".value").innerText();
    await openDemo(page, spending);
    const onOverview = await page.locator(".strip-bills .value").innerText();
    expect(onPlan).toBe(onOverview);
  }
});

test("a carried over amount is not shown on the row", async ({ page }) => {
  await openDemo(page, "/budget");
  await againstPlan(page);
  const groceries = row(page, "Flexible", "Groceries");
  await expect(groceries.locator(".plan-carry")).toHaveCount(0);
});

test("an empty month keeps its rows with history while one amount is typed", async ({ page }) => {
  await openDemo(page, JAN);
  await againstPlan(page);
  const all = page.locator("section.card tbody tr.plan-row");
  const before = await all.count();
  await row(page, "Unplanned", "Restaurants")
    .getByRole("button", { name: "Set plan for Restaurants" })
    .click();
  await page.keyboard.type("300");
  await page.keyboard.press("Enter");
  await expect(
    row(page, "Flexible", "Restaurants").getByRole("button", { name: "Edit plan for Restaurants" }),
  ).toBeFocused();
  await expect(all).toHaveCount(before);
  await expect(row(page, "Unplanned", "Pets")).toHaveCount(1);
  await expect(page.locator(".plan-row .fill.bad, .plan-spill")).toHaveCount(0);
});

test("a closed month shows spent only, no bills left, days left or paycheck callout", async ({
  page,
}) => {
  await openDemo(page, NOV);
  await expect(
    page.locator('section[aria-label="Budget pace"] .tile .label', { hasText: "Flexible" }),
  ).toHaveText("Flexible");
  await expect(page.getByText("Projected flexible")).toHaveCount(0);
  await expect(page.getByText("Bills left")).toHaveCount(0);
  await expect(page.getByText("Days left")).toHaveCount(0);
  await expect(page.locator(".callout")).toHaveCount(0);
});

test("an unplanned month and an unaffordable history show no caption sentences", async ({
  page,
}) => {
  await openDemo(page, JAN);
  await expect(page.getByText(/no budget yet|Not enough history/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Suggest a budget" })).toBeVisible();
});

test("an open budget draft hides the tables that edit the same month", async ({ page }) => {
  await openDemo(page, JAN);
  await page.getByRole("button", { name: "Suggest a budget" }).click();
  await expect(page.getByText("Suggested budget")).toBeVisible();
  await expect(group(page, "Flexible")).toHaveCount(0);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(group(page, "Flexible")).toBeVisible();
});

test("turning switches on does not move the columns", async ({ page }) => {
  await openDemo(page, "/budget");
  await againstPlan(page);
  const spent = group(page, "Flexible").getByRole("columnheader", { name: "Spent" });
  const before = await spent.boundingBox();
  await page.getByRole("button", { name: "Choose categories", exact: true }).click();
  await expect(page.getByRole("switch", { name: "Include Groceries" })).toBeVisible();
  expect(await spent.boundingBox()).toEqual(before);
});

test("an amount over the limit is flagged and not saved", async ({ page }) => {
  await openDemo(page, "/budget");
  await againstPlan(page);
  const groceries = row(page, "Flexible", "Groceries");
  await groceries.getByRole("button", { name: "Edit plan for Groceries" }).click();
  await page.keyboard.type("10000001");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Plan for Groceries")).toHaveAttribute("aria-invalid", "true");
  await page.keyboard.press("Escape");
  await expect(groceries.getByRole("button", { name: "Edit plan for Groceries" })).toHaveText(
    "$450",
  );
});

test("removing a fund offers Undo and an empty card has no table", async ({ page }) => {
  await openDemo(page, "/budget");
  await page.getByRole("button", { name: "Remove fund Travel" }).click();
  await expect(group(page, "Sinking funds").locator("table")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Remove fund Travel" })).toBeVisible();
});

test("a category name opens the category object, which links to its transactions for the month (specs/category-object.md)", async ({
  page,
}) => {
  await openDemo(page, "/budget");
  await row(page, "Flexible", "Groceries").getByRole("link", { name: "Groceries" }).click();
  await page.locator(".obj-panel [data-all-transactions]").click();
  await expect(page).toHaveURL(/transactions\?cat=.*counted=2026-12/);
});

test("Against plan shows what is left per row and in the header", async ({ page }) => {
  await openDemo(page, "/budget");
  await againstPlan(page);
  await expect(page.getByText(/Flexible left|a day/)).toHaveCount(0);
  await expect(group(page, "Flexible").getByRole("columnheader", { name: "Left" })).toHaveCount(1);
  await expect(row(page, "Flexible", "Groceries").locator("td").nth(3)).toHaveText(/^\$[\d,]+$/);
  const labels = page.locator('section[aria-label="Budget pace"] .tile .label');
  await expect(labels).toHaveText(["Planned", "Spent", "Left"]);
});

test("a row with no plan sits in Unplanned with Set, no bar and no average", async ({ page }) => {
  await openDemo(page, JAN);
  await againstPlan(page);
  const groceries = row(page, "Unplanned", "Groceries");
  await expect(groceries.getByRole("button", { name: "Set plan for Groceries" })).toBeVisible();
  await expect(groceries).not.toContainText("Avg");
  await expect(groceries.locator(".bar")).toHaveCount(0);
  await expect(page.locator(".plan-row .fill.bad, .plan-row .chip.neg")).toHaveCount(0);
});

test("at 1024 the page does not scroll sideways and the sinking fund lines up", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openDemo(page, "/budget");
  await againstPlan(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1024);
  const gap = await page.evaluate(() => {
    const th = [...document.querySelectorAll("th")].find((t) => t.textContent === "Target");
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Budget for Travel target"]',
    );
    if (!th || !input) return 99;
    const text =
      th.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(th).paddingRight);
    const value =
      input.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(input).paddingRight);
    return Math.abs(text - value);
  });
  expect(gap).toBeLessThan(2);
});

test("Set on an unplanned category opens the plan editor and moves the row back", async ({
  page,
}) => {
  await openDemo(page, "/budget");
  await againstPlan(page);
  await expect(row(page, "Unplanned", "Uncategorized").getByRole("button")).toHaveCount(0);
  await row(page, "Flexible", "Groceries")
    .getByRole("button", { name: "Edit plan for Groceries" })
    .click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  const set = row(page, "Unplanned", "Groceries").getByRole("button", {
    name: "Set plan for Groceries",
  });
  await expect(set).toBeFocused();
  await expect(row(page, "Unplanned", "Groceries").locator(".bar")).toHaveCount(0);
  await set.click();
  await expect(page.getByLabel("Plan for Groceries")).toBeFocused();
  await page.keyboard.type("450");
  await page.keyboard.press("Enter");
  await expect(
    row(page, "Flexible", "Groceries").getByRole("button", { name: "Edit plan for Groceries" }),
  ).toBeFocused();
  await expect(row(page, "Unplanned", "Groceries")).toHaveCount(0);
});

test("on a phone each plan figure has its label above it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDemo(page, "/budget");
  await againstPlan(page);
  const cells = row(page, "Flexible", "Groceries").locator("td[data-label]");
  await expect(cells).toHaveCount(3);
  const labels = await cells.evaluateAll((els) =>
    els.map((e) => getComputedStyle(e, "::before").content),
  );
  expect(labels).toEqual(['"Spent"', '"Plan"', '"Left"']);
  const stacked = await cells.evaluateAll((els) =>
    els.map((e) => getComputedStyle(e).flexDirection),
  );
  expect(stacked).toEqual(["column", "column", "column"]);
});

test("the header is the sum of the section headings, and paid bills show what was paid", async ({
  page,
}) => {
  await openDemo(page, "/budget");
  await againstPlan(page);
  const cents = (text: string) => Math.round(Number(text.replace(/[^0-9.-]/g, "")) * 100);
  const aside = (name: string) => group(page, name).locator(".card-head .aside").innerText();
  const pair = async (name: string) =>
    ((await aside(name)).match(/[+]?\$[\d,]+/g) ?? []).map((t) =>
      t.startsWith("+") ? -cents(t) : cents(t),
    );
  const [flexSpent = 0, flexPlan = 0] = await pair("Flexible");
  const [billsPaid = 0, billsPlan = 0] = await pair("Bills");
  const [yearSpent = 0, yearPlan = 0] = await pair("Non-monthly");
  const [loose = 0] = await pair("Unplanned");
  const value = (label: string) =>
    page
      .locator('section[aria-label="Budget pace"] .tile')
      .filter({ has: page.locator(".label", { hasText: new RegExp(`^${label}$`) }) })
      .locator(".value")
      .innerText();
  const outsidePlan = await group(page, "Bills")
    .locator("[data-marked-bill] td:nth-child(4)")
    .allInnerTexts();
  const planned =
    flexPlan + billsPlan + yearPlan - outsidePlan.reduce((sum, t) => sum + cents(t), 0);
  const spent = flexSpent + billsPaid + yearSpent + loose;
  expect(cents(await value("Planned"))).toBe(planned);
  expect(cents(await value("Spent"))).toBe(spent);
  expect(cents(await value("Left"))).toBe(planned - spent);
  const bills = group(page, "Bills").locator("tbody tr");
  const shown = await bills.locator("td:nth-child(4)").allInnerTexts();
  expect(shown.reduce((sum, t) => sum + cents(t), 0)).toBe(billsPlan);
  await expect(bills.filter({ hasText: "Gas & electric" }).locator("td").nth(2)).not.toHaveText(
    "$100",
  );
});

test("on a phone each sinking fund figure has its label above it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDemo(page, "/budget");
  const cells = group(page, "Sinking funds").locator("tbody tr").first().locator("td[data-label]");
  const labels = await cells.evaluateAll((els) =>
    els.map((e) => getComputedStyle(e, "::before").content),
  );
  expect(labels).toEqual(['"Target"', '"Saved"', '"Monthly"']);
  const tops = await cells.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(1);
});

for (const view of ["Against avg month", "Against plan"] as const) {
  test(`the Bills column reads Amount ${view}, on a phone too`, async ({ page }) => {
    await openDemo(page, "/budget");
    await page.getByRole("button", { name: view, exact: true }).click();
    await expect(group(page, "Bills").getByRole("columnheader", { name: "Amount" })).toHaveCount(1);
    await expect(group(page, "Bills").getByRole("columnheader", { name: "Plan" })).toHaveCount(0);
    await page.setViewportSize({ width: 375, height: 812 });
    const label = await row(page, "Bills", "Rent")
      .locator("td[data-label]")
      .evaluate((e) => getComputedStyle(e, "::before").content);
    expect(label).toBe('"Amount"');
  });
}
