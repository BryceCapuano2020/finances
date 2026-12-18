import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo, openNetInDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const GREEN = "rgb(31, 122, 82)";
const colorOf = (loc: import("@playwright/test").Locator) =>
  loc.evaluate((el) => getComputedStyle(el).color);

test.use({ viewport: { width: 1280, height: 900 } });

test("an overdrawn cash account keeps its minus so rows add up to the Total", async ({ page }) => {
  const snap = demoSnapshot();
  const savings = snap.accounts.find((a) => a.id === "savings");
  if (savings) savings.balanceCents = -148_000;
  await openLive(page, "/wealth", {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snap) }),
  });
  const cash = page.locator("table.accounts-grid").first();
  await expect(cash.locator("tbody tr")).toHaveCount(2);
  const rows = await cash.locator("tbody tr td.balance").allInnerTexts();
  expect(rows.some((r) => r.trim().startsWith("-"))).toBe(true);
  const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.-]/g, "")) * 100);
  const total = (await cash.locator("tfoot td.balance").textContent()) ?? "";
  expect(rows.reduce((a, r) => a + cents(r), 0)).toBe(cents(total));
});

test("a net-refund month on a category page reads +$ and green on the bar and readout", async ({
  page,
}) => {
  await openDemo(page, "/spending/category/travel?month=2026-12");
  const bar = page.locator(".obj-chart-wrap [aria-label^='Dec 2026']").first();
  await expect(bar).toHaveAttribute("aria-label", "Dec 2026 +$70");
  await bar.hover();
  const value = page.locator(".obj-figure .value");
  await expect(value).toHaveText("+$70");
  expect(await colorOf(value)).toBe(GREEN);
});

test("the net money-in hero figure is green", async ({ page }) => {
  await openNetInDemo(page, "/spending?p=month:2026-12-01");
  const hero = page.locator(".hero-number").first();
  await expect(hero).toHaveText(/^\+/);
  expect(await colorOf(hero)).toBe(GREEN);
});

test("a paired transfer is muted in the panel like in the row", async ({ page }) => {
  const snap = demoSnapshot();
  (snap as { transferPairs?: unknown }).transferPairs = [{ outId: "t-dinner", inId: "t-sam" }];
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snap) }),
  });
  const row = page.locator('[data-tx-id="t-sam"]');
  await expect(row.locator(".r")).toHaveClass(/muted/);
  await row.locator(".tx-main").click();
  await expect(page.locator(".drawer .panel-amount")).toHaveClass(/muted/);
});

test("a one-cent inflow reads $0 on Review like on Transactions", async ({ page }) => {
  const snap = demoSnapshot();
  snap.transactions.push({
    id: "tiny-in",
    accountId: "checking",
    date: "2026-12-09",
    amountCents: 1,
    merchant: "Cashback Penny",
    rawDescription: "CASHBACK PENNY",
    notes: "",
    pending: false,
    reviewed: false,
    categoryId: "coffee",
  });
  await openLive(page, "/review", {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snap) }),
  });
  const card = page.locator(".rv-card").first();
  await card.waitFor();
  for (let k = 0; k < 40 && !(await card.textContent())?.includes("Cashback Penny"); k++) {
    await page.keyboard.press("j");
    await page.waitForTimeout(80);
  }
  await expect(card.locator(".rv-amount")).toHaveText("$0");
});

test("the palette shows a money-in amount in green", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search pages, merchants and actions").fill("dana");
  const amount = page.locator(".palette-list .menu-option .muted .pos").first();
  await expect(amount).toHaveText("+$40");
  expect(await colorOf(amount)).toBe(GREEN);
});
