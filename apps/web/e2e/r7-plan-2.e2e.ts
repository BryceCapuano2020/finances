import { expect, type Locator, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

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
  const cells = await group(page, "Bills").locator("tbody tr td:nth-child(5)").allInnerTexts();
  return cells.reduce((n, t) => n + (/left/.test(t) ? cents(t) : 0), 0);
};

test("the Bills card unpaid total equals the Bills left tile, with no due sentence", async ({
  page,
}) => {
  for (const route of ["/plan", JAN]) {
    await openDemo(page, route);
    expect(await leftTotal(page)).toBe(cents(await tileValue(page, "Bills left")));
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
  const names = ["Flexible", "Non-monthly", "Bills"];
  const before = await Promise.all(names.map((n) => group(page, n).locator("tbody tr").count()));
  await expect(page.getByRole("button", { name: "Suggest a budget" })).toBeVisible();
  const copy = await page.getByRole("button", { name: "Copy last month" }).count();
  await row(page, "Flexible", "Restaurants")
    .getByRole("button", { name: "Set plan for Restaurants" })
    .click();
  await page.keyboard.type("300");
  await page.keyboard.press("Enter");
  await expect(
    row(page, "Flexible", "Restaurants").getByRole("button", { name: "Edit plan for Restaurants" }),
  ).toBeFocused();
  const after = await Promise.all(names.map((n) => group(page, n).locator("tbody tr").count()));
  expect(after).toEqual(before);
  await expect(page.getByRole("button", { name: "Suggest a budget" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy last month" })).toHaveCount(copy);
});

test("the Flexible tile and card come from the same rows, also when turned off", async ({
  page,
}) => {
  await openDemo(page, "/plan");
  const same = async () => {
    const aside = await group(page, "Flexible").locator(".card-head .aside").innerText();
    expect(cents(aside.split(" of ")[0] ?? "")).toBe(cents(await tileValue(page, "Flexible")));
  };
  await same();
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
  await page
    .locator("label.switch")
    .filter({ has: page.getByRole("switch", { name: "Include Groceries" }) })
    .click();
  await same();
});

test("a $0 plan on a row with no spend keeps the row and the focus", async ({ page }) => {
  await openDemo(page, JAN);
  await view(page, "Against plan");
  await row(page, "Flexible", "Groceries")
    .getByRole("button", { name: "Set plan for Groceries" })
    .click();
  await page.keyboard.type("50");
  await page.keyboard.press("Enter");
  const target = row(page, "Flexible", "Pets");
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
  const heights = await group(page, "Flexible")
    .locator("tbody tr")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
});

test("switches are centered on their row", async ({ page }) => {
  await openDemo(page, "/plan");
  const toggle = page.getByRole("switch", { name: "Show unused" });
  const margin = await page
    .locator("label.switch")
    .filter({ has: toggle })
    .evaluate((el) => getComputedStyle(el).marginBottom);
  expect(margin).toBe("0px");
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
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

test("a closed month is read only and its figures agree", async ({ page }) => {
  await openDemo(page, NOV);
  await view(page, "Against plan");
  await expect(page.getByRole("button", { name: /plan for/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Suggest a budget" })).toHaveCount(0);
  const aside = await group(page, "Flexible").locator(".card-head .aside").innerText();
  const sub = await tile(page, "Flexible").innerText();
  expect(sub.replace(/\s+/g, " ")).toContain(aside.replace(/^\$[\d,]+ of /, "of "));
  expect(cents(aside.split(" of ")[0] ?? "")).toBe(cents(await tileValue(page, "Flexible")));
});

test("a month with no average or no days yet shows no comparison chip", async ({ page }) => {
  await openDemo(page, JAN);
  await expect(tile(page, "Flexible").locator(".chip")).toHaveCount(0);
});

test("the suggested budget draft shows whole dollars", async ({ page }) => {
  await openDemo(page, JAN);
  await page.getByRole("button", { name: "Suggest a budget" }).click();
  const values = await page
    .getByLabel(/suggestion/)
    .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(values.length).toBeGreaterThan(0);
  for (const v of values) expect(v).toMatch(/^\$[\d,]+$/);
});

test("a disabled category leaves the Plan tiles", async ({ page }) => {
  await openDemo(page, "/plan");
  await view(page, "Against plan");
  const before = await tile(page, "Flexible").innerText();
  await goTo(page, "/settings/categories");
  await page.getByRole("row", { name: /Groceries/ }).click();
  await page.getByText("Hide", { exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await goTo(page, "/plan");
  await view(page, "Against plan");
  expect(await tile(page, "Flexible").innerText()).not.toBe(before);
  await expect(row(page, "Flexible", "Groceries")).toHaveCount(0);
});
