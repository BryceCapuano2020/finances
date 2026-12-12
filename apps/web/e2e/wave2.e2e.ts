import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick, settledText } from "./helpers.ts";

const section = (page: Page, name: string) => page.locator(`[aria-label="${name}"]`);

test.describe("dashboard v2", () => {
  test.beforeEach(async ({ page }) => openDemo(page, "/"));

  test("leads with spending pace and a chart with a usual line", async ({ page }) => {
    await expect(section(page, "Spending pace").locator("h2")).toHaveText(/^\$[\d,]+$/);
    await expect(section(page, "Spending pace").locator(".hchart-reference")).toHaveCount(1);
    const svg = section(page, "Spending pace").locator("svg[role=img]").first();
    const box = (await svg.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    await page.mouse.move(box.x + box.width * 0.3, box.y + 60);
    await expect(section(page, "Spending pace").locator(".hchart-tip")).toContainText("Usual");
  });

  test("lists what needs you and keeps a single column in order", async ({ page }) => {
    const bar = page.getByRole("button", { name: /to review/ });
    await expect(bar).toContainText("1 reconnect");
    await expect(bar).toContainText("bill");
    await bar.click();
    const needs = section(page, "Needs you");
    await expect(needs.locator("a").first()).toHaveAttribute("href", "#/transactions?review=1");
    await expect(needs).toContainText("Reconnect Example Card Co");
    await expect(needs).toContainText("due $");
    const order = await page.$$eval(".dash h2, .dash .networth .label", (els) =>
      els.map((e) => e.textContent ?? ""),
    );
    const idx = (t: string) => order.findIndex((x) => x.includes(t));
    expect(order[0]).toMatch(/^\$[\d,]+$/);
    expect(idx("Transactions")).toBeGreaterThan(0);
    expect(idx("Net worth")).toBeGreaterThan(idx("Transactions"));
    expect(idx("Investments")).toBeGreaterThan(idx("Net worth"));
    await expect(page.locator(".split")).toHaveCount(0);
  });

  test("drops resolved items from the banner", async ({ page }) => {
    await page.getByRole("link", { name: "Connections" }).click();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Remove" }).nth(1).click();
    await page.getByRole("link", { name: /^Transactions/ }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Needs review" }).click();
    for (let i = 0; i < 40; i++) {
      const first = page.locator(".check-btn:not(.on)").first();
      if ((await first.count()) === 0) break;
      await first.click();
    }
    await page.getByRole("link", { name: "Budget" }).click();
    await page.getByRole("link", { name: "Dashboard" }).click();
    const bar = page.locator(".banner-bar");
    await expect(bar).toContainText("bill");
    await expect(bar).not.toContainText("to review");
    await expect(bar).not.toContainText("reconnect");
  });
});

test.describe("budget v2", () => {
  test.beforeEach(async ({ page }) => openDemo(page, "/budget"));

  test("shows savings against an editable target, the savings rate and the third paycheck", async ({
    page,
  }) => {
    const savings = section(page, "Savings");
    await expect(savings).toContainText("Saved");
    await expect(savings).toContainText("Savings rate");
    const target = savings.locator(".cell-input");
    await target.click();
    await page.keyboard.type("2,500");
    await page.keyboard.press("Enter");
    await expect(target).toHaveValue("$2,500");
    await expect(page.getByText(/Three paydays this month/)).toBeVisible();
  });

  test("rows show planned, spent and the drift against usual", async ({ page }) => {
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Versus usual" }).first()).toBeVisible();
  });

  test("only capped categories turn red when over, and caps stop at three", async ({ page }) => {
    const redRows = await page.$$eval("tbody tr", (rows) =>
      rows.filter((r) => r.querySelector("td.neg")).map((r) => r.classList.contains("capped")),
    );
    expect(redRows.every(Boolean)).toBe(true);
    await page.getByRole("button", { name: "Cap Groceries" }).click();
    await page.getByRole("button", { name: "Cap Coffee shops" }).click();
    await expect(page.getByRole("button", { name: "Remove cap on Groceries" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "Cap Shopping" })).toBeDisabled();
    await page.getByRole("button", { name: "Remove cap on Groceries" }).click();
    await expect(page.getByRole("button", { name: "Cap Shopping" })).toBeEnabled();
  });

  test("sinking funds show the monthly set-aside and update when the target changes", async ({
    page,
  }) => {
    const funds = page.locator('section[aria-label="Sinking funds"]');
    const row = funds.locator("tbody tr").first();
    await expect(row).toContainText("Insurance");
    const before = await settledText(row.locator("td").nth(3));
    const target = row.locator(".cell-input").nth(1);
    await target.click();
    await page.keyboard.type("3000");
    await page.keyboard.press("Enter");
    await expect(row.locator("td").nth(3)).not.toHaveText(before);
    await pick(funds, "Add a fund", "Travel");
    await funds.getByRole("button", { name: "Add fund" }).click();
    await expect(funds.locator("tbody tr")).toHaveCount(2);
  });

  test("a new month copies the previous one", async ({ page }) => {
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(page.getByRole("heading", { name: "Budget Jan 2031" })).toBeVisible();
    const input = page.locator("section[aria-label='Fixed'] .cell-input").first();
    await expect(input).toBeVisible();
    await expect(input).toHaveValue("$2,000");
  });

  test("an empty month offers a suggested budget that can be edited and saved", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Previous month" }).click();
    await expect(page.getByRole("heading", { name: "Budget Nov 2030" })).toBeVisible();
    await page.getByRole("button", { name: "Suggest a budget" }).click();
    const rent = page.getByLabel("Budget for Rent suggestion");
    await expect(rent).toBeVisible();
    await rent.click();
    await page.keyboard.type("2100");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Save budget" }).click();
    const planned = page.getByLabel("Budget for Rent", { exact: true });
    await expect(planned).toHaveValue("$2,100");
    await planned.click();
    await page.keyboard.type("0");
    await page.keyboard.press("Enter");
    const suggest = page.getByRole("button", { name: /Suggest \$/ }).first();
    await expect(suggest).toBeVisible();
    await suggest.click();
    await expect(planned).not.toHaveValue("$0");
  });
});
