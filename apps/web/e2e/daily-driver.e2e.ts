import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick, reviewCount } from "./helpers.ts";

const row = (page: Page, merchant: string) =>
  page.locator(".tx-block").filter({ hasText: merchant }).first();

const moveTo = async (page: Page, merchant: string) => {
  await page.getByRole("heading", { name: "Transactions" }).click();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("j");
    if ((await page.locator(".tx-block.sel").first().innerText()).includes(merchant)) return;
  }
  throw new Error(`never reached ${merchant}`);
};

test.beforeEach(async ({ page }) => openDemo(page, "/spending/transactions"));

for (const width of [1280, 1440]) {
  test(`the primary filter row is one line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page, "/spending/transactions");
    const tops = await page
      .locator(".filters.primary > *")
      .evaluateAll((els) =>
        els.map((e) =>
          Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height),
        ),
      );
    expect(new Set(tops).size).toBe(1);
    await expect(page.getByLabel("Min amount")).toHaveCount(0);
    await page.getByRole("button", { name: "More filters" }).click();
    await expect(page.getByLabel("Min amount")).toBeVisible();
    await expect(page.getByLabel("To", { exact: true })).toBeVisible();
  });
}

test.describe("review inbox", () => {
  test("unreviewed rows carry a tick and reviewed rows do not", async ({ page }) => {
    const dot = (sel: string) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => getComputedStyle(el, "::before").content);
    expect(await dot(".tx-block.unreviewed")).not.toBe("none");
    expect(await dot(".tx-block:not(.unreviewed)")).toBe("none");
  });

  test("c opens a filterable picker, Enter applies and reviews", async ({ page }) => {
    await moveTo(page, "Pine Street Hardware");
    const before = await reviewCount(page);
    await page.keyboard.press("c");
    const input = page.getByLabel("Category", { exact: true }).last();
    await expect(page.locator(".picker")).toBeVisible();
    await expect(input).toBeFocused();
    await page.keyboard.type("rest");
    await expect(page.locator(".picker-list button")).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(page.locator(".picker")).toHaveCount(0);
    await expect(row(page, "Pine Street Hardware")).toContainText("Restaurants");
    expect(await reviewCount(page)).toBe(before - 1);
  });

  test("Escape closes the picker without changing the row", async ({ page }) => {
    await moveTo(page, "Pine Street Hardware");
    await page.keyboard.press("c");
    await page.keyboard.type("rent");
    await page.keyboard.press("Escape");
    await expect(page.locator(".picker")).toHaveCount(0);
    await expect(row(page, "Pine Street Hardware")).toContainText("Uncategorized");
  });
});

test.describe("logos and confidence", () => {
  test("shows a 20px round logo, initials as the fallback and a Check marker", async ({ page }) => {
    const img = row(page, "Corner Market").locator("img.logo");
    const box = (await img.boundingBox()) ?? { width: 0, height: 0 };
    expect(Math.round(box.width)).toBe(20);
    expect(Math.round(box.height)).toBe(20);
    expect(await img.evaluate((el) => getComputedStyle(el).borderRadius)).toBe("50%");
    await expect(row(page, "Bluebird Coffee").locator(".logo-initials svg")).toHaveCount(1);
    await expect(row(page, "Sam Rivera").locator(".logo-initials")).toHaveText("SR");
    await expect(row(page, "Pine Street Hardware")).toContainText("Check");
    await expect(row(page, "Corner Market")).not.toContainText("Check");
  });
});

test.describe("tags", () => {
  test("adds and removes a tag in the editor and filters by it", async ({ page }) => {
    await row(page, "Metro Transit").locator(".tx-main").click();
    const panel = page.locator(".drawer");
    await panel.getByLabel("Add tag").fill("trip");
    await panel.getByLabel("Add tag").press("Enter");
    await expect(panel).toContainText("#trip");
    await expect(row(page, "Metro Transit")).toContainText("#trip");
    await pick(page.locator(".filters.primary"), "Tag", "trip");
    await expect(row(page, "Metro Transit")).toBeVisible();
    await expect(row(page, "Corner Market")).toHaveCount(0);
    await panel.getByRole("button", { name: "Remove tag trip" }).click();
    await expect(row(page, "Metro Transit")).toHaveCount(0);
  });

  test("creates a new tag from the editor", async ({ page }) => {
    await row(page, "Corner Market").locator(".tx-main").click();
    await page.locator(".drawer").getByLabel("Add tag").fill("brandnew");
    await page.locator(".drawer").getByLabel("Add tag").press("Enter");
    await page.locator(".filters.primary").getByRole("button", { name: /^Tag/ }).click();
    await expect(page.locator(".menu-popover")).toContainText("brandnew");
  });
});

test.describe("search and saved filters", () => {
  test("text search narrows the list and a filter can be saved and reapplied", async ({ page }) => {
    await page.getByLabel("Search").fill("Metro");
    await expect(row(page, "Corner Market")).toHaveCount(0);
    await expect(row(page, "Metro Transit")).toBeVisible();
    await page.getByRole("button", { name: "Save filter" }).click();
    await page.getByLabel("Filter name").fill("Transit only");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const chip = page.getByRole("button", { name: "Transit only" });
    await expect(chip).toBeVisible();
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.getByLabel("Search")).toHaveValue("");
    await chip.click();
    await expect(page.getByLabel("Search")).toHaveValue("Metro");
    await expect(row(page, "Corner Market")).toHaveCount(0);
  });

  test("a signed max amount keeps only large spending", async ({ page }) => {
    await page.getByRole("button", { name: "More filters" }).click();
    await page.getByLabel("Max amount").fill("-100");
    await expect(row(page, "Pine Street Hardware")).toBeVisible();
    await expect(row(page, "Metro Transit")).toHaveCount(0);
    await expect(row(page, "Northwind Payroll")).toHaveCount(0);
  });

  test("the seeded saved filter applies amount and review filters", async ({ page }) => {
    await page.getByRole("button", { name: "Big charges" }).click();
    const rows = page.locator(".tx-block");
    expect(await rows.count()).toBeGreaterThan(0);
    await expect(page.locator(".tx-block:not(.unreviewed)")).toHaveCount(0);
    await expect(row(page, "Metro Transit")).toHaveCount(0);
  });
});

test.describe("paybacks", () => {
  test("shows a suggestion, l confirms it and the charge shows its net cost", async ({ page }) => {
    const sam = row(page, "Sam Rivera");
    await expect(sam).toContainText("Payback for Harbor Ramen Group Dec 9");
    await moveTo(page, "Sam Rivera");
    await page.keyboard.press("l");
    await expect(sam).not.toContainText("Payback for");
    const charge = row(page, "Harbor Ramen Group");
    await expect(charge.locator(".tx-main .num")).toHaveText("-$80.00");
    await expect(charge).toContainText("Paid back $30");
    await charge.locator(".tx-main").click();
    const panel = page.locator(".drawer");
    await expect(panel).toContainText("Net cost");
    await panel.getByText("Details").click();
    await expect(panel).toContainText("Gross $80.00");
  });

  test("the charge row shows the suggestion and confirms it", async ({ page }) => {
    const charge = page.locator('[data-tx-id="t-dinner"]');
    await expect(charge).toContainText("Payback from Sam Rivera");
    await charge.getByRole("button", { name: "Confirm (l)" }).click();
    await expect(charge).not.toContainText("Payback from");
    await expect(charge).toContainText("Paid back $30");
    await expect(row(page, "Sam Rivera")).not.toContainText("Payback for");
  });

  test("x dismisses a suggestion and leaves the charge gross", async ({ page }) => {
    const jo = row(page, "Jo Alvarez");
    await expect(jo).toContainText("Payback for Group Gift");
    await moveTo(page, "Jo Alvarez");
    await page.keyboard.press("x");
    await expect(jo).not.toContainText("Payback for");
    await expect(row(page, "Group Gift").locator(".tx-main .num")).toHaveText("-$60.00");
  });

  test("a confirmed charge shows net cost and transfers carry a marker", async ({ page }) => {
    await expect(row(page, "Gear Depot").locator(".tx-main .num")).toHaveText("-$120.00");
    await expect(row(page, "Gear Depot")).toContainText("Paid back $45");
    await expect(row(page, "Transfer to Savings").first()).toContainText("Transfer");
  });
});
