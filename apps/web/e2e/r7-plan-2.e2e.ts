import { billsView, DEMO_TODAY, demoSnapshot } from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { flexibleCents, flexibleRowSums, goTo, openDemo } from "./helpers.ts";

const JAN = "/plan?p=month:2031-01-01";
const NOV = "/plan?p=month:2030-11-01";
const group = (page: Page, name: string) => page.locator(`section.card[aria-label="${name}"]`);
const row = (page: Page, name: string, category: string) =>
  group(page, name).locator("tbody tr").filter({ hasText: category });
const tile = (page: Page, label: string) =>
  page
    .locator('section[aria-label="Budget pace"] .tile')
    .filter({ has: page.locator(".label", { hasText: new RegExp(`^${label}$`) }) });
const tileValue = (page: Page, label: string) => tile(page, label).locator(".value").innerText();
const view = (page: Page, name: "Against plan" | "Against avg month") =>
  page.getByRole("button", { name, exact: true }).click();
const cents = (text: string) => Math.round(Number(text.replace(/[^0-9.-]/g, "")) * 100);

const leftTotal = async (page: Page) => {
  const rows = group(page, "Bills").locator("tbody tr");
  let total = 0;
  for (let i = 0; i < (await rows.count()); i++) {
    if ((await rows.nth(i).locator(".bill-paid").count()) === 0)
      total += cents(await rows.nth(i).locator("td:nth-child(4)").innerText());
  }
  return total;
};

const nonFixedDue = (month: string) => {
  const fixed = new Set(
    demoSnapshot()
      .categories.filter((c) => c.variability === "fixed")
      .map((c) => c.id),
  );
  return billsView(demoSnapshot(), month, DEMO_TODAY)
    .rows.filter((r) => !r.paid && !fixed.has(r.categoryId))
    .reduce((sum, r) => sum + r.planCents, 0);
};

test("the Bills card unpaid total plus non-fixed bills due equals the Bills left tile, with no due sentence (owner decision 2026-12-15: Bills lists fixed bills only)", async ({
  page,
}) => {
  for (const [route, month] of [
    ["/plan", "2030-12"],
    [JAN, "2031-01"],
  ] as const) {
    await openDemo(page, route);
    expect((await leftTotal(page)) + nonFixedDue(month)).toBe(
      cents(await tileValue(page, "Bills left")),
    );
    await expect(page.getByText(/\d+ due this month/)).toHaveCount(0);
  }
});

test("a planned fixed category with no recurring stream still has a Bills row", async ({
  page,
}) => {
  await openDemo(page, "/plan");
  await expect(row(page, "Bills", "Gym")).toHaveCount(1);
});

test("typing one plan into an empty month hides nothing", async ({ page }) => {
  await openDemo(page, JAN);
  await view(page, "Against plan");
  const all = page.locator("section.card tbody tr.plan-row");
  const before = await all.count();
  await expect(page.getByRole("button", { name: "Suggest a budget" })).toBeVisible();
  await row(page, "Unplanned", "Restaurants")
    .getByRole("button", { name: "Set plan for Restaurants" })
    .click();
  await page.keyboard.type("300");
  await page.keyboard.press("Enter");
  await expect(
    row(page, "Flexible", "Restaurants").getByRole("button", { name: "Edit plan for Restaurants" }),
  ).toBeFocused();
  await expect(all).toHaveCount(before);
  await expect(page.getByRole("button", { name: "Suggest a budget" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy last month" })).toHaveCount(0);
});

test("the Flexible tile and card come from the same rows, also when turned off", async ({
  page,
}) => {
  await openDemo(page, "/plan");
  const same = async () => {
    expect((await flexibleRowSums(page)).spent).toBe(
      flexibleCents(await tileValue(page, "Flexible")),
    );
  };
  await same();
  await page.getByRole("button", { name: "Choose categories", exact: true }).click();
  await page
    .locator("label.switch")
    .filter({ has: page.getByRole("switch", { name: "Include Groceries" }) })
    .click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await same();
});

test("a $0 plan on a row with no spend keeps the row and the focus", async ({ page }) => {
  await openDemo(page, JAN);
  await view(page, "Against plan");
  await row(page, "Unplanned", "Groceries")
    .getByRole("button", { name: "Set plan for Groceries" })
    .click();
  await page.keyboard.type("50");
  await page.keyboard.press("Enter");
  const target = page.locator("tbody tr.plan-row").filter({ hasText: "Pets" });
  await target.getByRole("button", { name: "Set plan for Pets" }).click();
  await page.keyboard.type("50");
  await page.keyboard.press("Enter");
  await target.getByRole("button", { name: "Edit plan for Pets" }).click();
  await page.keyboard.type("0");
  await page.keyboard.press("Enter");
  await expect(target).toHaveCount(1);
  await expect(target.getByRole("button", { name: "Set plan for Pets" })).toBeFocused();
});

test("every bill row links to its transactions", async ({ page }) => {
  await openDemo(page, "/plan");
  const rows = group(page, "Bills").locator("tbody tr");
  const n = await rows.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await expect(rows.nth(i).locator("th a")).toHaveCount(1);
});

test("an unplanned row keeps one line and the common row height", async ({ page }) => {
  await openDemo(page, JAN);
  await view(page, "Against plan");
  const heights = await group(page, "Unplanned")
    .locator("tbody tr")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
});

test("switches are centered on their row", async ({ page }) => {
  await openDemo(page, "/plan");
  await page.getByRole("button", { name: "Choose categories", exact: true }).click();
  const mid = async (l: Locator) => {
    const b = await l.boundingBox();
    return (b?.y ?? 0) + (b?.height ?? 0) / 2;
  };
  const rows = page.locator("tbody tr.plan-row").filter({ has: page.locator("label.switch") });
  const n = await rows.count();
  expect(n).toBeGreaterThan(5);
  for (let i = 0; i < n; i++) {
    const r = rows.nth(i);
    const gap = (await mid(r.locator("label.switch"))) - (await mid(r.locator("th a")));
    expect(Math.abs(gap)).toBeLessThanOrEqual(1);
  }
});

test("a closed month is read only and its rows agree with the tile within half a dollar a row (check 8)", async ({
  page,
}) => {
  await openDemo(page, NOV);
  await view(page, "Against plan");
  await expect(page.getByRole("button", { name: /plan for/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Suggest a budget" })).toHaveCount(0);
  await expect(tile(page, "Planned")).toHaveCount(1);
  await view(page, "Against avg month");
  const rows = await page.locator('section.card[aria-label="Flexible"] tbody tr').count();
  expect(
    Math.abs(
      (await flexibleRowSums(page)).spent - flexibleCents(await tileValue(page, "Flexible")),
    ),
  ).toBeLessThanOrEqual(rows * 50);
});

test("a month with no average or no days yet shows no comparison chip", async ({ page }) => {
  await openDemo(page, JAN);
  await expect(tile(page, "Flexible").locator(".chip")).toHaveCount(0);
});

test("the suggested budget draft shows whole dollars", async ({ page }) => {
  await openDemo(page, JAN);
  await page.getByRole("button", { name: "Suggest a budget" }).click();
  await page.locator(":focus").blur();
  const values = await page
    .getByLabel(/suggestion/)
    .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(values.length).toBeGreaterThan(0);
  for (const v of values) expect(v).toMatch(/^\$[\d,]+$/);
});

test("a hidden category leaves the Plan rows and keeps the Plan tiles", async ({ page }) => {
  await openDemo(page, "/plan");
  await view(page, "Against plan");
  const before = await tile(page, "Spent").innerText();
  await goTo(page, "/settings/categories");
  await page.getByRole("row", { name: /Groceries/ }).click();
  await page.getByText("Hide", { exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await goTo(page, "/plan");
  await view(page, "Against plan");
  expect(await tile(page, "Spent").innerText()).toBe(before);
  await expect(row(page, "Flexible", "Groceries")).toHaveCount(0);
});
