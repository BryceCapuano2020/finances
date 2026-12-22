import {
  billsView,
  calendarView,
  cashFlowViews,
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  uncategorizedFlexibleCents,
} from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { flexibleRowSums, goTo, openDemo, openNetInDemo, pick } from "./helpers.ts";

const DEC = "month:2026-12-01";
const NOV = "month:2026-11-01";
const JAN = "month:2027-01-01";

const heroText = (page: Page) => page.locator('section[aria-label="Spending pace"]').innerText();
const endLabel = async (page: Page, name: string): Promise<string | null> =>
  (await heroText(page)).match(new RegExp(`${name}\\s*\\n?\\s*(\\$[\\d,]+)`))?.[1] ?? null;
// The screen swaps on a hash change, so a figure read straight after goTo can be the old screen's.
// Wait for the label to be on screen before reading its number.
const shownEndLabel = async (page: Page, name: string): Promise<string> => {
  await expect.poll(() => endLabel(page, name)).not.toBe(null);
  return (await endLabel(page, name)) as string;
};
const planAverage = async (page: Page): Promise<string> =>
  `$${Math.round((await flexibleRowSums(page)).avg / 100).toLocaleString("en-US")}`;
const flowRow = (page: Page, name: string) =>
  page
    .locator(".flow-table tbody tr")
    .filter({ has: page.getByRole("button", { name, exact: true }) });
const cells = async (page: Page, name: string) => {
  await expect(flowRow(page, name)).toHaveCount(1);
  return (await flowRow(page, name).locator("td").allInnerTexts()).map((t) => t.trim());
};
const planRow = (page: Page, name: string) =>
  page.locator('section.card[aria-label="Flexible"] tbody tr').filter({ hasText: name });

const insuranceProjected = () =>
  formatDollars(
    cashFlowViews(demoSnapshot(), "2026-12-01", "2026-12-31", DEMO_TODAY).projected.nodes.find(
      (n) => n.categoryId === "insurance",
    )?.valueCents ?? 0,
  );
const billsLeft = () => formatDollars(billsView(demoSnapshot(), "2026-12", DEMO_TODAY).leftCents);

const openCashTable = async (page: Page, period: string) => {
  await goTo(page, `/spending?view=cashflow&p=${period}`);
  await page.getByRole("button", { name: "Categories", exact: true }).click();
  await page.getByRole("button", { name: "Table", exact: true }).click();
};

test("December reads one projected, average and by-today figure on every screen, by-today within a dollar (check 9)", async ({
  page,
}) => {
  await openDemo(page, `/spending?p=${DEC}`);
  const overviewAvg = await endLabel(page, "Avg month");
  expect(overviewAvg).toBe("$1,053");
  const overviewSpent = dollars(await page.locator(".hero-number").innerText());
  // The gap shows in the Against view now that the strip has no chip.
  await page.getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: "Difference only", exact: true }).check();
  const overviewChip = (await page.locator(".hero-number").innerText()).replace(/[^0-9]/g, "");
  const overviewByToday = overviewSpent - Number(overviewChip);

  await goTo(page, `/budget?p=${DEC}`);
  await expect(page.locator('section[aria-label="Budget pace"] .chip')).toBeVisible();
  expect(Math.abs(dollars(await planAverage(page)) - overviewByToday)).toBeLessThanOrEqual(1);
  const planDelta = await page
    .locator('section[aria-label="Budget pace"] .compare-chip > span[aria-hidden]')
    .innerText();
  expect(planDelta.replace(/[^0-9]/g, "")).toBe(overviewChip);
});

test("a category reads the same average, by-today and difference on Plan and Cash flow", async ({
  page,
}) => {
  await openDemo(page, `/budget?p=${DEC}`);
  const plan = (await planRow(page, "Restaurants").locator("td").allInnerTexts()).map((t) =>
    t.trim(),
  );
  const drift = await planRow(page, "Restaurants")
    .locator(".compare-chip > span[aria-hidden]")
    .innerText();
  await openCashTable(page, DEC);
  const flow = await cells(page, "Restaurants");
  expect(flow[2]).toBe(plan[2]);
  expect(flow[3]).toBe(`+${drift}`);
});

test("net refunds read +, with no hyphen minus, everywhere", async ({ page }) => {
  await openNetInDemo(page, `/budget?p=${DEC}`);
  const planShopping = (await planRow(page, "Shopping").locator("td").allInnerTexts()).map((t) =>
    t.trim(),
  );
  expect(planShopping[1]).toBe("+$725");
  const main = await page.locator("main").innerText();
  expect(main).not.toMatch(/-\$\d/);
  await openCashTable(page, DEC);
  expect((await cells(page, "Shopping net in"))[0]).toBe("+$725");
  await goTo(page, `/spending?p=${DEC}`);
  await page.getByRole("button", { name: /Other/ }).click();
  await expect(
    page.locator(".breakdown .inside li", { hasText: "Shopping" }).locator(".amount"),
  ).toHaveText("+$725");
});

test("Cash flow spend matches Overview", async ({ page }) => {
  await openDemo(page, `/spending?p=${DEC}`);
  const total = (await page.locator(".breakdown .total").innerText()).trim();
  await openCashTable(page, DEC);
  await expect(page.locator(".hero-stats")).toContainText(total);
});

test("past and upcoming months keep Overview, Plan and Cash flow on one average", async ({
  page,
}) => {
  for (const period of [NOV, JAN]) {
    await openDemo(page, `/spending?p=${period}`);
    const overview = await endLabel(page, "Avg month");
    await goTo(page, `/budget?p=${period}`);
    await expect(page.locator('section.card[aria-label="Flexible"]')).toBeVisible();
    expect(await planAverage(page)).toBe(overview);
  }
});

test("a week reads its own dates and the daily average times its days", async ({ page }) => {
  await openDemo(page, "/budget");
  await openCashTable(page, DEC);
  const month = Number((await cells(page, "Restaurants"))[1]?.replace(/[^0-9]/g, ""));
  const weekPage = await page.context().newPage();
  await openDemo(weekPage, "/budget");
  await openCashTable(weekPage, "week:2026-12-07");
  const week = Number((await cells(weekPage, "Restaurants"))[1]?.replace(/[^0-9]/g, ""));
  expect(Math.abs(week - Math.round((month * 7) / 31))).toBeLessThanOrEqual(1);
  await flowRow(weekPage, "Uncategorized").getByRole("button").last().click();
  const panel = weekPage.locator('aside[aria-label="Uncategorized detail"]');
  await expect(panel).toContainText("Dec 7 to Dec 13, 2026");
  await expect(panel).toContainText("Sam Rivera");
  await expect(panel).toContainText("Pine Street Hardware");
});

test("the Uncategorized row in Breakdown lists its rows", async ({ page }) => {
  await openDemo(page, `/spending?p=${DEC}`);
  await page.locator(".breakdown button.name", { hasText: "Uncategorized" }).click();
  await expect(page.locator(".breakdown .inside")).toContainText("Pine Street Hardware");
});

test("the refund keeps its own date on the calendar", async ({ page }) => {
  await openNetInDemo(page, `/spending?p=${DEC}`);
  await expect(page.locator('[data-date="2026-12-01"]')).toContainText("$2,003");
  await expect(page.locator('[data-date="2026-12-07"]')).toContainText("+$897");
});

test("day totals agree on the calendar, the day list and Transactions", async ({ page }) => {
  const days = { "2026-12-07": "+$897", "2026-12-08": "$266", "2026-12-10": "$39" };
  await openNetInDemo(page, `/spending?p=${DEC}`);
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
  await openDemo(page, `/budget?p=${DEC}`);
  const tiles = page.locator('section[aria-label="Budget pace"]');
  await expect(tiles.locator(".tile .label")).toHaveText(["Flexible", "Bills left", "Days left"]);
  await expect(tiles.locator(".sub")).toHaveCount(0);
});

test("a year with no history shows no chip", async ({ page }) => {
  await openDemo(page, "/spending?p=year:2025-01-01");
  await expect(page.locator(".compare-chip")).toHaveCount(0);
});

const dollars = (text: string | null | undefined): number =>
  Number((text ?? "").replace(/[^0-9.-]/g, "").replace(/^-$/, "0"));
const signedDollars = (text: string, under: boolean): number => {
  const n = Number(text.replace(/[^0-9]/g, ""));
  return under ? -n : n;
};
const chipValue = async (chip: Locator): Promise<number> =>
  signedDollars(
    await chip.locator("span[aria-hidden]").innerText(),
    /^Down/.test((await chip.locator(".sr").textContent()) ?? ""),
  );
const planRowAverages = async (page: Page): Promise<number> => {
  const rows = page.locator('section.card[aria-label="Flexible"] tbody tr');
  await expect(rows.first()).toBeVisible();
  const cells = await rows.locator("td:nth-child(4)").allInnerTexts();
  return cells.reduce((total, c) => total + dollars(c), 0);
};
const planRowChips = async (page: Page): Promise<number> => {
  const rows = page.locator('section.card[aria-label="Flexible"] tbody tr');
  const chips = await rows.locator("td:nth-child(5) .chip").all();
  const values = await Promise.all(chips.map((c) => chipValue(c)));
  return values.reduce((total, v) => total + v, 0);
};
const within = (a: number, b: number, tolerance: number) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(tolerance);

const settled = (page: Page) =>
  page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));

test("hiding a category in Settings leaves every figure where it was", async ({ page }) => {
  await openDemo(page, `/budget?p=${DEC}`);
  const planBefore = await planAverage(page);
  await goTo(page, `/spending?p=${DEC}`);
  const spent = await page.locator(".hero-number").innerText();
  const avg = await endLabel(page, "Avg month");
  await settled(page);
  const side = await page.locator("aside, nav").first().innerText();
  await goTo(page, "/settings/categories");
  await page.getByRole("button", { name: "Groceries", exact: true }).click();
  await page.getByText("Hide", { exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("tr", { hasText: "Groceries" })).toContainText("Hidden");
  await goTo(page, `/spending?p=${DEC}`);
  await expect(page.locator(".hero-number")).toHaveText(spent);
  expect(await endLabel(page, "Avg month")).toBe(avg);
  await settled(page);
  expect(await page.locator("aside, nav").first().innerText()).toBe(side);
  await goTo(page, `/budget?p=${DEC}`);
  await expect(planRow(page, "Groceries")).toHaveCount(0);
  await expect(page.locator('section[aria-label="Budget pace"]')).toContainText(spent);
  expect(await planAverage(page)).toBe(planBefore);
  await openCashTable(page, DEC);
  await expect(flowRow(page, "Groceries")).toHaveCount(1);
});

test("Turn off moves Overview and Plan together", async ({ page }) => {
  await openDemo(page, `/budget?p=${DEC}`);
  await page.getByRole("button", { name: "Choose categories", exact: true }).click();
  await page
    .locator("label.switch")
    .filter({ has: page.getByRole("switch", { name: "Include Groceries" }) })
    .click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  const tile = page
    .locator('section[aria-label="Budget pace"] .tile')
    .filter({ hasText: "Flexible" })
    .first();
  const planSpent = (await tile.locator(".value").innerText()).trim();
  await goTo(page, `/spending?p=${DEC}`);
  await expect(page.locator(".hero-number")).toHaveText(planSpent);
  expect(planSpent).not.toBe("+$337");
});

test("rows add up to the average, by-today and chip headlines on Plan", async ({ page }) => {
  // The headline and the rows can paint a frame apart, so poll the gap until both have rendered.
  const gap = async (rows: () => Promise<number>, headline: () => Promise<number>) =>
    Math.abs((await rows()) - (await headline()));
  for (const period of [DEC, NOV]) {
    await openDemo(page, `/budget?p=${period}`);
    await expect(page.locator('section[aria-label="Budget pace"] .chip')).toBeVisible();
    await expect
      .poll(() =>
        gap(
          () => planRowAverages(page),
          async () => dollars(await planAverage(page)),
        ),
      )
      .toBeLessThanOrEqual(2);
  }
  await openDemo(page, `/budget?p=${DEC}`);
  const chip = page.locator('section[aria-label="Budget pace"] .chip');
  await expect(chip).toBeVisible();
  await expect
    .poll(() =>
      gap(
        () => planRowChips(page),
        () => chipValue(chip),
      ),
    )
    .toBeLessThanOrEqual(3);
});

test("a week average is the daily average times its days on Overview and Cash flow", async ({
  page,
}) => {
  await openNetInDemo(page, `/spending?p=${DEC}`);
  const month = dollars(await shownEndLabel(page, "Avg month"));
  await goTo(page, "/spending?p=week:2026-12-07");
  const week = dollars(await shownEndLabel(page, "Avg week"));
  within(week, Math.round((month * 7) / 31), 3);
  await openCashTable(page, "week:2026-12-07");
  let total = 0;
  for (const name of ["Food", "Shopping net in", "Public transit"])
    total += dollars((await cells(page, name))[1]);
  within(total, week, 3);
});

test("projected flexible rows on Cash flow add up to the headline", async ({ page }) => {
  await openNetInDemo(page, `/spending?p=${DEC}`);
  const headline = dollars(await endLabel(page, "Projected"));
  await openCashTable(page, DEC);
  await page.getByRole("button", { name: "Projected", exact: true }).click();
  let total = 0;
  for (const name of ["Groceries", "Restaurants", "Coffee shops", "Public transit"])
    total += dollars((await cells(page, name))[0]);
  total -= dollars((await cells(page, "Shopping net in"))[0]);
  total += uncategorizedFlexibleCents(demoSnapshot(), "2026-12") / 100;
  within(total, headline, 3);
});

test("a net credit reads + on the week chart and Breakdown rows, with the +$30 uncategorized money in netted (check 10)", async ({
  page,
}) => {
  await openNetInDemo(page, "/spending?p=week:2026-12-07");
  const hero = (await page.locator(".hero-number").innerText()).trim();
  expect(hero, "check 10 nets the +$30 uncategorized money in").toBe("+$561");
  // This week holds the demo day, so the chart has no "Spent" end label yet. charts.test.tsx covers its sign.
  await expect(page.locator(".spend-end", { hasText: "Spent" })).toHaveCount(0);
  await page.locator(".breakdown button.name", { hasText: "Uncategorized" }).click();
  await expect(page.locator(".breakdown .inside")).toContainText("+$30");
  expect(await page.locator("main").innerText()).not.toMatch(/-\$\d/);
});

test("the insurance bill is on the calendar, in Non-monthly on Plan and in the projection, but not in Bills left (owner decision 2026-12-15: Bills left counts only the Bills card)", async ({
  page,
}) => {
  await openDemo(page, `/spending?p=${DEC}`);
  const due = calendarView(demoSnapshot(), "2026-12", DEMO_TODAY).days.find(
    (d) => d.date === "2026-12-20",
  );
  await expect(page.locator('[data-date="2026-12-20"]')).toContainText(
    formatDollars(due?.futureBillCents ?? 0),
  );
  const overviewLeft = await page.locator(".strip-bills .value").innerText();
  await goTo(page, `/budget?p=${DEC}`);
  await expect(page.locator('section[aria-label="Budget pace"]')).toContainText(overviewLeft);
  await expect(
    page.locator('section.card[aria-label="Non-monthly"] tbody tr', { hasText: "Insurance" }),
  ).toHaveCount(1);
  await openCashTable(page, DEC);
  await page.getByRole("button", { name: "Projected", exact: true }).click();
  expect((await cells(page, "Insurance"))[0]).toBe(insuranceProjected());
});

test("a closed month lists the rent charge, not the refund that netted it", async ({ page }) => {
  await openDemo(page, `/budget?p=${NOV}`);
  const rent = page
    .locator("section.card", { hasText: "Bills" })
    .locator("tbody tr", { hasText: "Rent" });
  await expect(rent).toContainText("Nov 1");
  await expect(rent).toContainText("$2,000");
  await expect(rent).toContainText("Paid");
});

test("a bill with a steady rhythm projects into an upcoming month", async ({ page }) => {
  await openDemo(page, `/budget?p=${JAN}`);
  const gas = page
    .locator("section.card", { hasText: "Bills" })
    .locator("tbody tr", { hasText: "Gas & electric" });
  await expect(gas).toContainText("Jan 9");
  const left = await page
    .locator('section[aria-label="Budget pace"] .tile')
    .filter({ hasText: "Bills left" })
    .innerText();
  await goTo(page, `/spending?p=${JAN}`);
  await expect(page.locator(".hero-stats")).toContainText(left.replace("Bills left", "").trim());
  await expect(page.locator('[data-date="2027-01-09"]')).toContainText("$");
});

const billsCard = (page: Page) => page.locator("section.card", { hasText: "Bills" }).first();
test("Bills left counts only unpaid Bills card rows, and the projection counts every bill due (owner decision 2026-12-15: Bills left counts only the Bills card)", async ({
  page,
}) => {
  await openDemo(page, `/spending?p=${DEC}`);
  const overview = await page.locator(".strip-bills .value").innerText();
  expect(overview.trim()).toBe(billsLeft());
  await goTo(page, `/budget?p=${DEC}`);
  await expect(page.locator('section[aria-label="Budget pace"]')).toContainText(billsLeft());
  const gas = billsCard(page).locator("tbody tr", { hasText: "Gas & electric" });
  await expect(gas).not.toContainText("$13");
  await openCashTable(page, DEC);
  await page.getByRole("button", { name: "Projected", exact: true }).click();
  expect((await cells(page, "Insurance"))[0]).toBe(insuranceProjected());
});

test("moving the paid rent to Shopping leaves Bills left alone (owner decision 2026-12-15: Bills left counts only the Bills card)", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  await page
    .locator("[data-tx-id]")
    .filter({ hasText: "Maple Property" })
    .first()
    .locator(".tx-main")
    .click();
  await pick(page.locator(".drawer"), "Category", "Shopping");
  await expect(page.getByText("Category saved")).toBeVisible();
  await page.keyboard.press("Escape");
  await goTo(page, `/spending?p=${DEC}`);
  await expect(page.locator(".strip-bills .value")).toHaveText(billsLeft());
  await goTo(page, `/budget?p=${DEC}`);
  await expect(page.locator('section[aria-label="Budget pace"]')).toContainText(billsLeft());
  await expect(billsCard(page).locator("tbody tr", { hasText: "Rent" })).not.toContainText("left");
});

test("Insurance has one schedule and one place on Budget, in Non-monthly (owner decision 2026-12-15: Bills lists fixed bills only)", async ({
  page,
}) => {
  await openDemo(page, `/budget?p=${DEC}`);
  await expect(billsCard(page).locator("tbody tr", { hasText: "Insurance" })).toHaveCount(0);
  await expect(page.locator("main").getByText("Insurance", { exact: true })).toHaveCount(1);
  await expect(page.locator('section.card[aria-label="Sinking funds"]')).not.toContainText(
    "Insurance",
  );
  await expect(page.locator('section.card[aria-label="Non-monthly"]')).toContainText("Insurance");
});

test("a hidden category shows as one Hidden row so the Flexible rows add up", async ({ page }) => {
  await openDemo(page, "/settings/categories");
  await page.getByRole("button", { name: "Groceries", exact: true }).click();
  await page.getByText("Hide", { exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("tr", { hasText: "Groceries" })).toContainText("Hidden");
  await goTo(page, `/budget?p=${DEC}`);
  await expect(planRow(page, "Hidden")).toHaveCount(1);
  await expect(planRow(page, "Groceries")).toHaveCount(0);
  expect(await planAverage(page)).not.toBe("$0");
  expect(await planRowAverages(page)).toBe(dollars(await planAverage(page)));
  const chip = await chipValue(page.locator('section[aria-label="Budget pace"] .chip'));
  expect(await planRowChips(page)).toBe(chip);
});

test("a finished month shows Avg month once and no separate Avg by today", async ({ page }) => {
  await openDemo(page, "/budget");
  await openCashTable(page, NOV);
  for (const name of ["Groceries", "Restaurants", "Coffee shops", "Shopping"]) {
    await expect.poll(async () => (await cells(page, name))[1], name).toMatch(/\$\d/);
    expect((await cells(page, name))[2], name).toBe("-");
  }
});

const spentOf = (text: string): number => {
  const n = Number(text.replace(/[^0-9]/g, ""));
  return text.trim().startsWith("+") ? -n : n;
};

test("rows add to the shown total on Budget and Cash flow, within half a dollar a row (check 8)", async ({
  page,
}) => {
  await openDemo(page, `/budget?p=${DEC}`);
  const rows = await page
    .locator('section.card[aria-label="Flexible"] tbody tr td:nth-child(3)')
    .allInnerTexts();
  const near = (a: number, b: number) =>
    expect(Math.abs(a - b)).toBeLessThanOrEqual(rows.length / 2);
  near(await planRowAverages(page), dollars(await planAverage(page)));
  const head = await page
    .locator('section[aria-label="Budget pace"] .tile .value')
    .first()
    .innerText();
  near(
    rows.reduce((total, t) => total + spentOf(t), 0),
    spentOf(head),
  );
  await openCashTable(page, DEC);
  const food = ["Groceries", "Restaurants", "Coffee shops"];
  for (const col of [0, 1, 2]) {
    let total = 0;
    for (const n of food) total += dollars((await cells(page, n))[col]);
    expect(Math.abs(total - dollars((await cells(page, "Food"))[col]))).toBeLessThanOrEqual(
      food.length / 2,
    );
  }
});

test("an uncategorized charge shows as its own row, netted with uncategorized money in (check 10), and counts in the headline", async ({
  page,
}) => {
  await openNetInDemo(page, `/budget?p=${DEC}`);
  const row = planRow(page, "Uncategorized");
  await expect(row).toHaveCount(1);
  await expect(row.locator("td").nth(1)).toHaveText("$98");
  await expect(row.locator("a")).toHaveCount(0);
  await expect(
    page.locator('section[aria-label="Budget pace"]'),
    "check 10 nets the +$50 uncategorized money in",
  ).toContainText("+$239");
});

test("Wealth header holds the change figure once for every range (861)", async ({ page }) => {
  await openDemo(page, "/wealth");
  const netWorth = page.getByRole("region", { name: "Net worth", exact: true });
  for (const range of ["1M", "3M", "6M", "1Y", "ALL"]) {
    await netWorth.getByRole("button", { name: range, exact: true }).click();
    const text = await page.locator(".networth-head .tile").textContent();
    const figures = (text ?? "").match(/\$[\d,]+/g) ?? [];
    expect(figures, range).toHaveLength(2);
    expect(new Set(figures).size, range).toBe(2);
  }
});
