import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const dollars = /\$[\d,]+/;
const sidebarWealth = async (page: Page) =>
  ((
    await page
      .getByRole("link", { name: /^Wealth/ })
      .first()
      .innerText()
  ).match(dollars) ?? [""])[0];
const headline = (page: Page) => page.locator(".networth .value");
const row = (page: Page, name: string) =>
  page.locator("tr", { has: page.getByRole("rowheader", { name }) });

test("headline, chart end tag and sidebar agree and leave out closed accounts", async ({
  page,
}) => {
  await openDemo(page, "/wealth");
  const side = await sidebarWealth(page);
  await expect(headline(page)).toHaveText(side);
  await expect(page.locator(".networth .hchart text", { hasText: side }).first()).toBeVisible();
  await page.getByText("Include accounts before").click();
  await expect(headline(page)).toHaveText(side);
});

test("hiding an account moves the headline and Portfolio value, and Undo restores them", async ({
  page,
}) => {
  await openDemo(page, "/wealth");
  const before = await headline(page).innerText();
  const portfolio = page
    .locator('section[aria-label="Investment performance"] .tile')
    .filter({ hasText: "Portfolio value" })
    .locator(".value");
  const portfolioBefore = await portfolio.innerText();
  await page.getByRole("button", { name: "Hide Roth IRA 3002" }).click();
  await expect(headline(page)).not.toHaveText(before);
  await expect(headline(page)).toHaveText(await sidebarWealth(page));
  await expect(portfolio).not.toHaveText(portfolioBefore);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(headline(page)).toHaveText(before);
  await expect(portfolio).toHaveText(portfolioBefore);
});

test("hiding shows an Undo toast and moves focus into the page, not the body", async ({ page }) => {
  await openDemo(page, "/wealth");
  await page.getByRole("button", { name: "Hide Auto loan 4001" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Loans", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
});

test("rename save and cancel return focus to the rename button", async ({ page }) => {
  await openDemo(page, "/wealth");
  await page.getByRole("button", { name: "Rename Roth IRA 3002" }).click();
  await page.getByRole("textbox", { name: "Name for Roth IRA 3002" }).press("Escape");
  await expect(page.getByRole("button", { name: "Rename Roth IRA 3002" })).toBeFocused();
  await page.getByRole("button", { name: "Rename Roth IRA 3002" }).click();
  const field = page.getByRole("textbox", { name: "Name for Roth IRA 3002" });
  await field.fill("Retirement");
  await field.press("Enter");
  await expect(page.getByRole("button", { name: "Rename Retirement" })).toBeFocused();
});

test("Show hidden is a single labelled toggle that resets after the last account is shown", async ({
  page,
}) => {
  await openDemo(page, "/wealth");
  await page.getByRole("button", { name: "Hide Roth IRA 3002" }).click();
  const toggle = page.getByRole("button", { name: /^Hidden/ });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(toggle).not.toContainText("Hide hidden");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Show Roth IRA 3002" }).click();
  await expect(toggle).toHaveCount(0);
  await page.getByRole("button", { name: "Hide Roth IRA 3002" }).click();
  await expect(row(page, "Roth IRA 3002")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Hidden/ })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("Wealth has no Reconnect button", async ({ page }) => {
  await openDemo(page, "/wealth");
  await expect(page.getByRole("button", { name: "Reconnect" })).toHaveCount(0);
});

test("the performance section and the account card do not share a heading", async ({ page }) => {
  await openDemo(page, "/wealth");
  await expect(page.getByRole("heading", { name: "Investments", exact: true })).toHaveCount(1);
});

test("banking rows name the product, not the institution twice", async ({ page }) => {
  await openDemo(page, "/wealth");
  await expect(row(page, "Checking 1001")).toBeVisible();
  await expect(row(page, "Checking 1001")).toContainText("Example Bank");
});

test("an account name opens its transactions", async ({ page }) => {
  await openDemo(page, "/wealth");
  await page.getByRole("link", { name: "Checking 1001" }).click();
  await expect(page).toHaveURL(/#\/spending\/transactions\?.*acct=checking/);
});

test("a stale account is marked in its row with the date it last updated", async ({ page }) => {
  await openDemo(page, "/wealth");
  const stale = row(page, "Auto loan 4001");
  await expect(stale).toContainText("Stale");
  await expect(stale).toContainText("Dec 2");
  await expect(row(page, "Checking 1001")).not.toContainText("Stale");
});

test("group totals sit under Balance in cents", async ({ page }) => {
  await openDemo(page, "/wealth");
  const card = page.locator("section.card", {
    has: page.getByRole("heading", { name: "Cash", exact: true }),
  });
  const total = card.locator("tfoot .balance");
  await expect(total).toHaveText("$568.00".replace("568", "56,800"));
  const balance = await card.locator("tbody tr").first().locator("td.balance").boundingBox();
  const sum = await total.boundingBox();
  expect(
    Math.abs((balance?.x ?? 0) + (balance?.width ?? 0) - ((sum?.x ?? 1) + (sum?.width ?? 1))),
  ).toBeLessThan(2);
});

for (const size of [
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
]) {
  test(`account tables fit the card with every action visible at ${size.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await openDemo(page, "/wealth");
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".accounts-grid")].map(
        (t) => (t.parentElement?.scrollWidth ?? 0) - (t.parentElement?.clientWidth ?? 0),
      ),
    );
    expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
    const heights = await page
      .locator(".accounts-grid tbody tr")
      .evaluateAll((rs) => rs.map((r) => Math.round(r.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
  });
}

test("a long account name is cut with an ellipsis on one line", async ({ page }) => {
  await openDemo(page, "/wealth");
  await page.getByRole("button", { name: "Rename Checking 1001" }).click();
  const field = page.getByRole("textbox", { name: "Name for Checking 1001" });
  await field.fill("A".repeat(80));
  await field.press("Enter");
  const heights = await page
    .locator(".accounts-grid tbody tr")
    .evaluateAll((rs) => rs.map((r) => Math.round(r.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
});

test("Investments range changes do not move the tables below", async ({ page }) => {
  await openDemo(page, "/wealth");
  const section = page.locator('section[aria-label="Investment performance"]');
  const top = () =>
    page.evaluate(
      () =>
        (document.querySelector('section[aria-label="Cash"]')?.getBoundingClientRect().y ?? 0) -
        (document.querySelector("main h1")?.getBoundingClientRect().y ?? 0),
    );
  const before = await top();
  await section.getByRole("button", { name: "3Y", exact: true }).click();
  await section.getByText(/%/).first().waitFor();
  expect(Math.abs((await top()) - before)).toBeLessThan(1);
  await section.getByRole("button", { name: "ALL", exact: true }).click();
  await page.waitForTimeout(300);
  expect(Math.abs((await top()) - before)).toBeLessThan(1);
});

test("Investments ALL starts where Net worth ALL starts", async ({ page }) => {
  await openDemo(page, "/wealth");
  await page.getByRole("button", { name: "ALL", exact: true }).first().click();
  const section = page.locator('section[aria-label="Investment performance"]');
  await section.getByRole("button", { name: "ALL", exact: true }).click();
  const net = await page.locator(".networth svg").getAttribute("data-from");
  await expect(section.locator("svg")).toHaveAttribute("data-from", net ?? "");
});

test("tiles keep a gap above the chart axis", async ({ page }) => {
  await openDemo(page, "/wealth");
  const section = page.locator('section[aria-label="Investment performance"]');
  const tiles = await section.locator(".tiles").boundingBox();
  const svg = await section.locator("svg").boundingBox();
  expect((svg?.y ?? 0) - ((tiles?.y ?? 0) + (tiles?.height ?? 0))).toBeGreaterThanOrEqual(12);
});

test("investment empty states drop dead tiles and the range control", async ({ page }) => {
  await page.goto("/?demo&investments=no-prices#/wealth");
  const section = page.locator('section[aria-label="Investment performance"]');
  await expect(section.getByText("Portfolio value")).toBeVisible();
  await expect(section.getByText("SPY return")).toHaveCount(0);
  await page.goto("/?demo&investments=single-point#/wealth");
  await expect(section.getByText("Portfolio value")).toBeVisible();
  await expect(section.getByRole("button", { name: "ALL", exact: true })).toHaveCount(0);
  const tiles = await section
    .locator(".tile")
    .evaluateAll((t) => t.map((e) => e.getBoundingClientRect().width));
  expect(tiles.length).toBe(2);
  expect(tiles[0]).toBeGreaterThan(250);
});

test("the Show hidden button does not push the page down", async ({ page }) => {
  await openDemo(page, "/wealth");
  const top = () =>
    page.evaluate(
      () =>
        (document.querySelector(".networth")?.getBoundingClientRect().y ?? 0) -
        (document.querySelector("main h1")?.getBoundingClientRect().y ?? 0),
    );
  const before = await top();
  await page.getByRole("button", { name: "Hide Roth IRA 3002" }).click();
  await page.getByRole("button", { name: /^Hidden/ }).waitFor();
  expect(Math.abs((await top()) - before)).toBeLessThan(1);
});

test("the backfill switch off track is visible against white", async ({ page }) => {
  await openDemo(page, "/wealth");
  await page.getByText("Include accounts before").click();
  const color = await page
    .locator(".networth .switch-track")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  const [r, g, b] = (color.match(/\d+/g) ?? []).map(Number);
  const lin = (c: number) => (c / 255) ** 2.2;
  const lum = 0.2126 * lin(r ?? 255) + 0.7152 * lin(g ?? 255) + 0.0722 * lin(b ?? 255);
  expect(1.05 / (lum + 0.05)).toBeGreaterThanOrEqual(3);
});
