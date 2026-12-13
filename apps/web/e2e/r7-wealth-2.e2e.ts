import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const performance = '[aria-label="Investment performance"]';
const worth = '[aria-label="Net worth"] .hchart';

test("Return differs between 1Y and 3Y", async ({ page }) => {
  await openDemo(page, "/wealth");
  const value = page
    .locator(`${performance} .tile`)
    .filter({ hasText: /^Return/ })
    .locator(".value");
  const oneYear = await value.innerText();
  await page.getByRole("button", { name: "3Y", exact: true }).first().click();
  await expect(value).not.toHaveText(oneYear);
});

test("Portfolio value equals the Investments total with a single history point", async ({
  page,
}) => {
  await page.goto("/?demo&investments=single-point#/wealth");
  const portfolio = page
    .locator(`${performance} .tile`)
    .filter({ hasText: "Portfolio value" })
    .locator(".value");
  const total = page
    .locator("section.card", {
      has: page.getByRole("heading", { name: "Investments", exact: true }),
    })
    .locator("tfoot .balance");
  const groupTotal = (await total.innerText()).replace(/\.00$/, "");
  await expect(portfolio).toHaveText(groupTotal);
});

test("Undo of a hide returns focus to the restored row name", async ({ page }) => {
  await openDemo(page, "/wealth");
  await page.getByRole("button", { name: "Hide Roth IRA 3002" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("link", { name: "Roth IRA 3002" })).toBeFocused();
});

test("the Transactions account filter names accounts like Wealth", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page
    .getByRole("button", { name: /^Account/ })
    .first()
    .click();
  const menu = page.locator(".menu-popover");
  await expect(menu.getByRole("button", { name: "Savings 1002" })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Example Bank/ })).toHaveCount(0);
});

test("the Net worth axis does not start at $0", async ({ page }) => {
  await openDemo(page, "/wealth");
  const labels = await page.locator(`${worth} .hchart-text`).allInnerTexts();
  expect(labels).not.toContain("$0");
});

test("arrow keys scrub the chart and announce the value", async ({ page }) => {
  await openDemo(page, "/wealth");
  const chart = page.getByRole("slider", { name: /^Net worth over/ });
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  const first = await chart.getAttribute("aria-valuetext");
  expect(first).toMatch(/Net worth .*\$[\d,]+/);
  await expect(page.locator(`${worth} .hchart-tip`)).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  expect(await chart.getAttribute("aria-valuetext")).not.toBe(first);
  await page.keyboard.press("Escape");
  await expect(page.locator(`${worth} .hchart-tip`)).toHaveCount(0);
});

test("the tooltip stays clear of the axis and labels the value", async ({ page }) => {
  await openDemo(page, "/wealth");
  const svg = page.locator(`${worth} svg`);
  const box = (await svg.boundingBox())!;
  const margin = Number(await svg.getAttribute("data-margin-left"));
  await page.mouse.move(box.x + margin + 1, box.y + 100);
  const tip = page.locator(`${worth} .hchart-tip`);
  await expect(tip).toContainText("Net worth");
  const tipBox = (await tip.boundingBox())!;
  expect(tipBox.x).toBeGreaterThanOrEqual(box.x + margin - 1);
  await page.mouse.move(box.x + box.width - 100, box.y + 100);
  const right = (await tip.boundingBox())!;
  expect(right.x + right.width).toBeLessThanOrEqual(box.x + box.width);
});

test("the portfolio tooltip is labeled", async ({ page }) => {
  await openDemo(page, "/wealth");
  const svg = page.locator(`${performance} svg`).first();
  const box = (await svg.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 100);
  await expect(page.locator(`${performance} .hchart-tip`)).toContainText("Portfolio");
});
