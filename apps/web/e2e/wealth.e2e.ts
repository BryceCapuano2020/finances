import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const row = (page: import("@playwright/test").Page, name: string) =>
  page.locator("tr", { has: page.getByRole("rowheader", { name }) });

test("Wealth is the home for accounts", async ({ page }) => {
  await openDemo(page, "/accounts");
  await expect(page).toHaveURL(/#\/wealth/);
  await expect(page.locator("main h1")).toHaveText("Wealth");
  await expect(page.getByRole("link", { name: /^Accounts/ })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Source" }).first()).toBeVisible();
});

test("account names are clean and carry a logo", async ({ page }) => {
  await openDemo(page, "/wealth");
  await expect(row(page, "Example Bank 1001")).toBeVisible();
  await expect(row(page, "Roth IRA 3002")).toBeVisible();
  await expect(row(page, "Example Bank 1001").locator(".logo")).toBeVisible();
});

test("renaming an account updates it", async ({ page }) => {
  await openDemo(page, "/wealth");
  await page.getByRole("button", { name: "Rename Example Bank 1001" }).click();
  const field = page.getByRole("textbox", { name: "Name for Example Bank 1001" });
  await field.fill("Joint account");
  await field.press("Enter");
  await expect(row(page, "Joint account")).toBeVisible();
  await expect(row(page, "Example Bank 1001")).toHaveCount(0);
});

test("hiding an account removes it and Show hidden brings it back", async ({ page }) => {
  await openDemo(page, "/wealth");
  const totals = page.locator(".card", { hasText: "Cash" }).locator(".aside .num").first();
  const before = await totals.textContent();
  await page.getByRole("button", { name: "Hide Example Bank 1001" }).click();
  await expect(row(page, "Example Bank 1001")).toHaveCount(0);
  await expect(totals).not.toHaveText(before ?? "");
  await page.getByRole("button", { name: /Show hidden/ }).click();
  await expect(row(page, "Example Bank 1001")).toBeVisible();
  await page.getByRole("button", { name: "Show Example Bank 1001" }).click();
  await expect(page.getByRole("button", { name: /Show hidden/ })).toHaveCount(0);
  await expect(totals).toHaveText(before ?? "");
});

test("a card with a login problem offers Reconnect", async ({ page }) => {
  await openDemo(page, "/wealth");
  await expect(page.getByRole("button", { name: "Reconnect" }).first()).toBeVisible();
});
