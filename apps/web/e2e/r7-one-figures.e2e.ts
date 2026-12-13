import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const MINUS = "−";
const DEC = "month:2030-12-01";
const NOV = "month:2030-11-01";
const JAN = "month:2031-01-01";

const side = async (page: Page, label: string): Promise<string | null> => {
  const fig = page.locator(".side-fig").filter({ has: page.locator(".label", { hasText: label }) });
  return (await fig.count()) === 0
    ? null
    : (await fig.first().locator(".value").innerText()).trim();
};
const heroText = (page: Page) => page.locator('section[aria-label="Spending pace"]').innerText();
const endLabel = async (page: Page, name: string): Promise<string | null> =>
  (await heroText(page)).match(new RegExp(`${name}\\s*\\n?\\s*(\\$[\\d,]+)`))?.[1] ?? null;
const planAverage = async (page: Page): Promise<string | null> =>
  (await page.locator('section.card[aria-label="Flexible"] .card-head .aside').innerText()).match(
    /of avg (\$[\d,]+)/,
  )?.[1] ?? null;
const flowRow = (page: Page, name: string) =>
  page
    .locator(".flow-table tbody tr")
    .filter({ has: page.getByRole("button", { name, exact: true }) });
const cells = async (page: Page, name: string) =>
  (await flowRow(page, name).locator("td").allInnerTexts()).map((t) => t.trim());
const planRow = (page: Page, name: string) =>
  page.locator('section.card[aria-label="Flexible"] tbody tr').filter({ hasText: name });

const band = async (page: Page) => {
  await page.getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: "All spending, bills as a band", exact: true }).check();
  await page.keyboard.press("Escape");
};

const openCashTable = async (page: Page, period: string) => {
  await goTo(page, `/spending?view=cashflow&p=${period}`);
  await page.getByRole("button", { name: "Categories", exact: true }).click();
  await page.getByRole("button", { name: "Table", exact: true }).click();
};

test("December reads one projected, average and by-today figure on every screen", async ({
  page,
}) => {
  await openDemo(page, `/spending?p=${DEC}`);
  const overviewAvg = await endLabel(page, "Avg month");
  const overviewChip = ((await page.locator(".compare-chip").textContent()) ?? "")
    .match(/\$([\d,]+)/)?.[1]
    ?.replace(/,/g, "");
  const overviewToday = await side(page, "Avg month by today");
  const overviewProjected = await side(page, "Projected flexible");
  expect(overviewAvg).toBe("$1,107");

  await goTo(page, `/plan?p=${DEC}`);
  await expect(page.locator('section[aria-label="Budget pace"] .chip')).toBeVisible();
  expect(await planAverage(page)).toBe(overviewAvg);
  const planTiles = await page.locator('section[aria-label="Budget pace"]').innerText();
  expect(planTiles.replace(/\s+/g, "")).toContain(`Projectedflexible${overviewProjected}`);
  const planDelta =
    (await page.locator('section[aria-label="Budget pace"] .chip').textContent()) ?? "";
  expect(planDelta.replace(/[^0-9]/g, "")).toBe(overviewChip);

  await goTo(page, `/spending?p=${DEC}`);
  await band(page);
  const bandProjected = await side(page, "Projected total");
  expect(bandProjected).not.toBeNull();
  await openCashTable(page, DEC);
  await page.getByRole("button", { name: "Projected", exact: true }).click();
  await expect(
    page.locator(".tiles .stat, .tiles > div").filter({ hasText: "Spent" }).first(),
  ).toContainText(bandProjected as string);
  expect(overviewToday).not.toBeNull();
});

test("a category reads the same average, by-today and difference on Plan and Cash flow", async ({
  page,
}) => {
  await openDemo(page, `/plan?p=${DEC}`);
  const plan = (await planRow(page, "Restaurants").locator("td").allInnerTexts()).map((t) =>
    t.trim(),
  );
  await openCashTable(page, DEC);
  const flow = await cells(page, "Restaurants");
  expect(flow[1]).toBe(plan[2]);
  expect(flow[3]).toBe(plan[3]);
  expect(plan[3]).toMatch(/^\+\$\d+/);
});

test("net refunds read with one minus and one sign everywhere", async ({ page }) => {
  await openDemo(page, `/plan?p=${DEC}`);
  const planShopping = (await planRow(page, "Shopping").locator("td").allInnerTexts()).map((t) =>
    t.trim(),
  );
  expect(planShopping[1]).toBe(`${MINUS}$725`);
  const main = await page.locator("main").innerText();
  expect(main).not.toMatch(/-\$\d/);
  await openCashTable(page, DEC);
  expect((await cells(page, "Shopping net in"))[0]).toBe(`${MINUS}$725`);
  await goTo(page, `/spending?p=${DEC}`);
  await page.getByRole("button", { name: /Other/ }).click();
  await expect(
    page.locator(".breakdown .inside li", { hasText: "Shopping" }).locator(".amount"),
  ).toHaveText(`${MINUS}$725`);
});

test("the sidebar and Cash flow spend match Overview", async ({ page }) => {
  await openDemo(page, `/spending?p=${DEC}`);
  const total = (await page.locator(".breakdown .total").innerText()).trim();
  await expect(page.locator("aside, nav").first()).toContainText(total);
  await openCashTable(page, DEC);
  await expect(page.locator('section[aria-label="Cash flow figures"]')).toContainText(total);
});

test("past and upcoming months keep Overview, Plan and Cash flow on one average", async ({
  page,
}) => {
  for (const period of [NOV, JAN]) {
    await openDemo(page, `/spending?p=${period}`);
    const overview = await endLabel(page, "Avg month");
    await goTo(page, `/plan?p=${period}`);
    await expect(page.locator('section.card[aria-label="Flexible"]')).toBeVisible();
    expect(await planAverage(page)).toBe(overview);
  }
});

test("a week reads its own dates and the daily average times its days", async ({ page }) => {
  await openDemo(page, `/plan?p=${DEC}`);
  const month = Number(
    (await planRow(page, "Restaurants").locator("td").nth(2).innerText()).replace(/[^0-9]/g, ""),
  );
  await openCashTable(page, "week:2030-12-02");
  const week = Number((await cells(page, "Restaurants"))[1]?.replace(/[^0-9]/g, ""));
  expect(Math.abs(week - Math.round((month * 7) / 31))).toBeLessThanOrEqual(1);
  await flowRow(page, "Uncategorized").getByRole("button").last().click();
  const panel = page.locator('aside[aria-label="Uncategorized detail"]');
  await expect(panel).not.toContainText("Sam Rivera");
  await expect(panel).toContainText("Pine Street Hardware");
});

test("the Uncategorized row in Breakdown lists its rows", async ({ page }) => {
  await openDemo(page, `/spending?p=${DEC}`);
  await page.locator(".breakdown button.name", { hasText: "Uncategorized" }).click();
  await expect(page.locator(".breakdown .inside")).toContainText("Pine Street Hardware");
});

test("the refund keeps its own date on the calendar", async ({ page }) => {
  await openDemo(page, `/spending?p=${DEC}`);
  await expect(page.locator('[data-date="2030-12-01"]')).toContainText("$2,003");
  await expect(page.locator('[data-date="2030-12-07"]')).toContainText("+$898");
});

test("day totals agree on the calendar, the day list and Transactions", async ({ page }) => {
  const days = { "2030-12-07": "+$898", "2030-12-08": "$211", "2030-12-10": "$39" };
  await openDemo(page, `/spending?p=${DEC}`);
  for (const [date, total] of Object.entries(days)) {
    const cell = page.locator(`.cal-day[data-date="${date}"]`);
    await cell.click();
    await expect(cell).toContainText(total);
    await expect(page.locator(".day-list .total").first()).toHaveText(total);
  }
  await goTo(page, "/spending/transactions");
  for (const [date, total] of Object.entries(days)) {
    await expect(page.locator(`section[aria-label="${date}"] .day-head .num`)).toHaveText(total);
  }
});

test("Plan tiles are label over number with no caption lines", async ({ page }) => {
  await openDemo(page, `/plan?p=${DEC}`);
  const tiles = page.locator('section[aria-label="Budget pace"]');
  await expect(tiles.locator(".tile .label", { hasText: "Avg month by today" })).toBeVisible();
  await expect(tiles.locator(".tile .label", { hasText: "Projected flexible" })).toBeVisible();
  await expect(tiles.locator(".sub")).toHaveCount(0);
});

test("a year with no history shows no chip", async ({ page }) => {
  await openDemo(page, "/spending?p=year:2029-01-01");
  await expect(page.locator(".compare-chip")).toHaveCount(0);
});
