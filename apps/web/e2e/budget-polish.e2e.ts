import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const dollars = (text: string): number => Number(text.replace(/[^0-9.-]/g, "") || 0);

test.beforeEach(async ({ page }) => openDemo(page, "/budget"));

test("versus usual is honest mid-month and silent for future months", async ({ page }) => {
  const internet = page.locator("tbody tr").filter({ hasText: "Internet" }).first();
  await expect(internet).not.toContainText("100% below");
  await expect(page.locator("tbody").first()).not.toContainText("100% below usual");
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { name: "Budget Jan 2031" })).toBeVisible();
  await expect(page.locator("td.drift").filter({ hasText: /usual/ })).toHaveCount(0);
});

test("left reconciles with planned, rollover and spent in every row", async ({ page }) => {
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { name: "Budget Jan 2031" })).toBeVisible();
  const rows = page.locator(
    'section[aria-label="Fixed"] tbody tr, section[aria-label="Flex"] tbody tr, section[aria-label="Non-monthly"] tbody tr',
  );
  const n = await rows.count();
  expect(n).toBeGreaterThan(5);
  for (let i = 0; i < n; i++) {
    const row = rows.nth(i);
    const planned = dollars(await row.locator(".cell-input").inputValue());
    const rollover = dollars(await row.locator("td.rollover").innerText());
    const spent = dollars(await row.locator("td.spent").innerText());
    const left = dollars(await row.locator("td.left").innerText());
    expect(left).toBe(planned + rollover - spent);
  }
});

test("the three tables share one column grid", async ({ page }) => {
  const xs = async (name: string) =>
    page
      .locator(`section[aria-label="${name}"] thead th`)
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  const fixed = await xs("Fixed");
  expect(fixed.length).toBeGreaterThanOrEqual(7);
  expect(await xs("Flex")).toEqual(fixed);
  expect(await xs("Non-monthly")).toEqual(fixed);
});

test("sinking funds have no caption, show the date once and focus the new target", async ({
  page,
}) => {
  const funds = page.locator('section[aria-label="Sinking funds"]');
  await expect(funds).not.toContainText("Set aside a little");
  await expect(funds).not.toContainText(/\w{3}, \w{3} \d{1,2}, \d{4}/);
  await funds.getByLabel("Add a fund").selectOption({ label: "Travel" });
  await funds.getByRole("button", { name: "Add fund" }).click();
  const target = funds.getByLabel("Budget for Travel target");
  await expect(target).toBeFocused();
  await expect(target).toHaveValue("0");
  await page.keyboard.type("1200");
  await page.keyboard.press("Escape");
  await expect(target).toHaveValue("$0");
  await target.click();
  await page.keyboard.type("1200");
  await page.keyboard.press("Enter");
  await expect(target).toHaveValue("$1,200");
});

test("the savings headline is label-over-number tiles with no sentence", async ({ page }) => {
  const savings = page.locator('section[aria-label="Savings"]');
  for (const label of ["Saved", "Target", "Savings rate"]) {
    await expect(
      savings.locator(".tile .label").filter({ hasText: new RegExp(`^${label}$`, "i") }),
    ).toHaveCount(1);
  }
  await expect(savings).not.toContainText("of a");
  const target = savings.getByLabel("Budget for savings target");
  await target.click();
  await page.keyboard.type("2,500");
  await page.keyboard.press("Enter");
  await expect(target).toHaveValue("$2,500");
});

test("investment tiles drop the in and out sub-line", async ({ page }: { page: Page }) => {
  await page.goto("/?demo#/accounts");
  const s = page.locator('section[aria-label="Investment performance"]');
  await expect(s).toContainText("Net contributions", { ignoreCase: true });
  await expect(s).not.toContainText(/in, \$/);
});
