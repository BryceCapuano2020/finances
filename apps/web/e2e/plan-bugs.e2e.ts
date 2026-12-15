import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const JAN = "/plan?p=month:2031-01-01";
const group = (page: Page, name: string) => page.locator(`section.card[aria-label="${name}"]`);
const view = (page: Page, name: "Against plan" | "Against avg month") =>
  page.getByRole("button", { name, exact: true }).click();
const planCell = (page: Page, category: string) =>
  group(page, "Flexible")
    .locator("tbody tr")
    .filter({ hasText: category })
    .getByRole("button", { name: new RegExp(`plan for ${category}`) });

test("Suggest a budget and Save leave Bills paid at or above zero and Gas matching Bills", async ({
  page,
}) => {
  await openDemo(page, JAN);
  await page.getByRole("button", { name: "Suggest a budget" }).click();
  const suggestedGas = await page.getByLabel("Budget for Gas & electric suggestion").inputValue();
  await page.getByRole("button", { name: "Save budget" }).click();
  const aside = await group(page, "Bills").locator(".card-head .aside").innerText();
  expect(aside).not.toContain("-");
  const gasRow = group(page, "Bills").locator("tbody tr").filter({ hasText: "Gas & electric" });
  await expect(gasRow.locator("button")).toHaveText(suggestedGas);
});

test("Non-monthly hides Insurance in a month it is not due", async ({ page }) => {
  await openDemo(page, JAN);
  await view(page, "Against plan");
  await expect(group(page, "Non-monthly").getByText("Insurance")).toHaveCount(0);
});

test("the plan editor keeps the number and the rows in place", async ({ page }) => {
  await openDemo(page, "/plan");
  await view(page, "Against plan");
  const cell = planCell(page, "Groceries");
  const rowBelow = group(page, "Flexible").locator("tbody tr").nth(1);
  const before = await cell.boundingBox();
  const gapBefore = ((await rowBelow.boundingBox())?.y ?? 0) - (before?.y ?? 0);
  await cell.click();
  const input = page.getByLabel("Plan for Groceries");
  const during = await input.boundingBox();
  expect(during?.x).toBe(before?.x);
  expect(during?.width).toBe(before?.width);
  const inputTop = (await input.boundingBox())?.y ?? 0;
  expect(((await rowBelow.boundingBox())?.y ?? 0) - inputTop).toBe(gapBefore);
});

test("a bad plan amount names the problem and keeps editing", async ({ page }) => {
  await openDemo(page, "/plan");
  await view(page, "Against plan");
  await planCell(page, "Groceries").click();
  await page.keyboard.type("abc");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Invalid" })).toBeVisible();
  await expect(page.getByLabel("Plan for Groceries")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Plan for Groceries").fill("10000001");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Too large" })).toBeVisible();
  await page.getByLabel("Plan for Groceries").blur();
  await expect(page.getByLabel("Plan for Groceries")).toBeVisible();
});

test("clearing a plan offers Undo", async ({ page }) => {
  await openDemo(page, "/plan");
  await view(page, "Against plan");
  const cell = planCell(page, "Groceries");
  const label = await cell.innerText();
  await cell.click();
  await page.keyboard.type("0");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Groceries plan cleared");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(planCell(page, "Groceries")).toHaveText(label);
});

test("Suggest a budget keeps focus on a control and shows the error in a cell", async ({
  page,
}) => {
  await openDemo(page, JAN);
  await page.getByRole("button", { name: "Suggest a budget" }).click();
  await expect(page.locator(":focus")).toHaveAttribute("aria-label", /suggestion/);
  const cell = page.locator("input[aria-label$=' suggestion']").first();
  await cell.fill("abc");
  await cell.blur();
  await expect(page.getByRole("alert").filter({ hasText: "Invalid" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Suggest a budget" })).toBeFocused();
});

test("the Compare against choice keeps the first section in place and survives a reload", async ({
  page,
}) => {
  await openDemo(page, "/plan");
  await view(page, "Against avg month");
  const tops = () =>
    page
      .locator('section.card[aria-label="Flexible"]')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  const before = await tops();
  await view(page, "Against plan");
  expect(await tops()).toEqual(before);
  await page.reload();
  await expect(page.getByRole("button", { name: "Against plan", exact: true })).toHaveClass(/on/);
});

test("goal form errors are red and do not move the fields", async ({ page }) => {
  await openDemo(page, "/plan/goals");
  await page.getByRole("button", { name: "Add goal" }).click();
  const form = page.locator(".drawer");
  const target = form.getByLabel("Target", { exact: true });
  const before = (await target.boundingBox())?.y;
  await form.getByRole("button", { name: "Save" }).click();
  const error = form.getByText("Above $0");
  await expect(error).toBeVisible();
  await expect(error).toHaveCSS("color", "rgb(196, 53, 43)");
  expect((await target.boundingBox())?.y).toBe(before);
});

test("Saved so far shows whole dollars", async ({ page }) => {
  await openDemo(page, "/plan/goals");
  await page.getByRole("button", { name: "Emergency fund" }).click();
  const row = page.locator(".obj-figure [data-prop='Saved']");
  await expect(row.locator(".value")).not.toContainText(/\.\d/);
  await row.getByRole("button", { name: "Edit saved" }).click();
  expect(await row.getByRole("textbox", { name: "saved" }).inputValue()).not.toMatch(/\.\d/);
});
