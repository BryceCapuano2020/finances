import { expect, type Locator, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: import("@playwright/test").Page, title: string) =>
  page.locator("section.card", { has: page.getByRole("heading", { name: title, exact: true }) });
const rowNames = (scope: Locator) => scope.locator("tbody th").allInnerTexts();
const cents = (text: string) => Math.round(Number(text.replace(/[^\d.-]/g, "")) * 100);

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Hide keeps the row in place while Hidden is shown, out of the Total, dimmed", async ({
    page,
  }) => {
    await openDemo(page, "/wealth");
    const cards = card(page, "Credit cards");
    await page.getByRole("button", { name: "Hide Card 3" }).click();
    await page.getByRole("button", { name: /^Hidden/ }).click();
    const before = await rowNames(cards);
    await page.getByRole("button", { name: "Hide Card 1" }).click();
    expect(await rowNames(cards)).toEqual(before);
    const dimmed = cards.locator("tr.account-hidden");
    await expect(dimmed).toHaveCount(2);
    const shown = await cards.locator("tbody tr:not(.account-hidden) td.balance").allInnerTexts();
    const total = await cards.locator("tfoot td.balance").innerText();
    expect(shown.map(cents).reduce((a, b) => a + b, 0)).toBe(cents(total));
    expect(
      Number(await dimmed.first().evaluate((el) => getComputedStyle(el).opacity)),
    ).toBeLessThan(0.5);
  });

  test("with every card hidden there is no $0 Total", async ({ page }) => {
    await openDemo(page, "/wealth");
    for (const name of ["Card 1", "Card 2", "Card 3"]) {
      await page.getByRole("button", { name: `Hide ${name}` }).click();
    }
    await page.getByRole("button", { name: /^Hidden/ }).click();
    const cards = card(page, "Credit cards");
    await expect(cards.locator("tbody tr")).toHaveCount(3);
    await expect(cards.locator("tfoot")).toHaveCount(0);
  });

  test("hiding the last account in a group keeps the scroll and focuses a nearby control", async ({
    page,
  }) => {
    await openDemo(page, "/wealth");
    await page.getByRole("button", { name: "Hide Auto loan" }).scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Hide Auto loan" }).click();
    await expect(card(page, "Loans")).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before / 2);
    const focused = await page.evaluate(() => document.activeElement?.tagName);
    expect(focused).toBe("BUTTON");
    await expect(page.locator("main h1")).not.toBeFocused();
  });

  test("hiding an investment account moves the Performance chart end with the tile", async ({
    page,
  }) => {
    await openDemo(page, "/wealth");
    await page.getByRole("button", { name: "Hide Roth IRA" }).click();
    const tile = page.locator(".investments .tile", { hasText: "Portfolio value" }).locator(".num");
    const value = await tile.first().innerText();
    await expect(
      page.locator(".investments .hchart text", { hasText: value }).first(),
    ).toBeVisible();
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test("a tap shows the tooltip, it stays, and tapping elsewhere clears it", async ({ page }) => {
    await openDemo(page, "/wealth");
    const worth = page.locator('section[aria-label="Net worth"]');
    const svg = worth.locator(".hchart svg");
    await svg.scrollIntoViewIfNeeded();
    const box = (await svg.boundingBox())!;
    const tip = worth.locator(".hchart-tip");
    await page.touchscreen.tap(box.x + box.width * 0.6, box.y + 60);
    await expect(tip).toBeVisible();
    const sw = (await worth.locator("label.switch").boundingBox())!;
    const t = (await tip.boundingBox())!;
    expect(t.y).toBeGreaterThanOrEqual(sw.y + sw.height);
    expect(t.x).toBeGreaterThanOrEqual(0);
    expect(t.x + t.width).toBeLessThanOrEqual(375);
    await page.waitForTimeout(400);
    await expect(tip).toBeVisible();
    await page.touchscreen.tap(20, 20);
    await expect(tip).toHaveCount(0);
  });

  test("the tooltip glides across the midpoint without a jump", async ({ page }) => {
    await openDemo(page, "/wealth");
    const worth = page.locator('section[aria-label="Net worth"]');
    const svg = worth.locator(".hchart svg");
    await svg.scrollIntoViewIfNeeded();
    const box = (await svg.boundingBox())!;
    const tip = worth.locator(".hchart-tip");
    const xs: number[] = [];
    for (const f of [0.4, 0.45, 0.5, 0.55, 0.6]) {
      await page.touchscreen.tap(box.x + box.width * f, box.y + 60);
      await expect(tip).toBeVisible();
      xs.push((await tip.boundingBox())!.x);
    }
    for (let i = 1; i < xs.length; i++) {
      expect(Math.abs(xs[i]! - xs[i - 1]!)).toBeLessThan(60);
    }
  });
});

test("Wealth marks a card stale when Connections needs a sign in (853)", async ({ page }) => {
  await openDemo(page, "/wealth");
  const cardRows = page.locator("tbody tr").filter({ hasText: "Example Card Co" });
  await expect(cardRows).toHaveCount(3);
  for (const row of await cardRows.all()) {
    await expect(row.locator("td.age")).toHaveAttribute("title", /stale/);
  }
  const stale = await page.locator("td.age[title$=', stale']").count();
  const pill = await page
    .getByLabel(/account.? stale/)
    .first()
    .getAttribute("aria-label");
  expect(pill).toContain(`${stale} ${stale === 1 ? "account" : "accounts"} stale`);
});
