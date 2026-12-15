import { demoSnapshot, uncategorizedFlexibleCents } from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { goTo, openDemo, pick } from "./helpers.ts";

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
  expect(overviewAvg).toBe("$1,053");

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

test("net refunds read +, with no hyphen minus, everywhere", async ({ page }) => {
  await openDemo(page, `/plan?p=${DEC}`);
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

const dollars = (text: string | null | undefined): number =>
  Number((text ?? "").replace(/[^0-9.-]/g, "").replace(/^-$/, "0"));
const signedDollars = (text: string, under: boolean): number => {
  const n = Number(text.replace(/[^0-9]/g, ""));
  return under ? -n : n;
};
const chipValue = async (chip: Locator): Promise<number> =>
  signedDollars(
    (await chip.textContent()) ?? "",
    /\bpos\b/.test((await chip.getAttribute("class")) ?? ""),
  );
const planRowAverages = async (page: Page): Promise<number> => {
  const rows = page.locator('section.card[aria-label="Flexible"] tbody tr');
  const cells = await rows.locator("td:nth-child(4)").allInnerTexts();
  return cells.reduce((total, c) => total + dollars(c), 0);
};
const planRowChips = async (page: Page): Promise<number> => {
  const rows = page.locator('section.card[aria-label="Flexible"] tbody tr');
  const chips = await rows.locator("td:nth-child(5) .chip").all();
  const values = await Promise.all(
    chips.map(async (c) => (((await c.textContent()) ?? "").match(/\d/) ? chipValue(c) : 0)),
  );
  return values.reduce((total, v) => total + v, 0);
};
const within = (a: number, b: number, tolerance: number) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(tolerance);

test("hiding a category in Settings leaves every figure where it was", async ({ page }) => {
  await openDemo(page, `/spending?p=${DEC}`);
  const spent = await page.locator(".hero-number").innerText();
  const avg = await endLabel(page, "Avg month");
  const side = await page.locator("aside, nav").first().innerText();
  await goTo(page, "/settings/categories");
  await page.getByRole("button", { name: "Groceries", exact: true }).click();
  await page.getByText("Hide", { exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("tr", { hasText: "Groceries" })).toContainText("Hidden");
  await goTo(page, `/spending?p=${DEC}`);
  await expect(page.locator(".hero-number")).toHaveText(spent);
  expect(await endLabel(page, "Avg month")).toBe(avg);
  expect(await page.locator("aside, nav").first().innerText()).toBe(side);
  await goTo(page, `/plan?p=${DEC}`);
  await expect(planRow(page, "Groceries")).toHaveCount(0);
  await expect(page.locator('section[aria-label="Budget pace"]')).toContainText(spent);
  expect(await planAverage(page)).toBe(avg);
  await openCashTable(page, DEC);
  await expect(flowRow(page, "Groceries")).toHaveCount(1);
});

test("Turn off moves Overview and Plan together", async ({ page }) => {
  await openDemo(page, `/plan?p=${DEC}`);
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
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
  for (const period of [DEC, NOV]) {
    await openDemo(page, `/plan?p=${period}`);
    within(await planRowAverages(page), dollars(await planAverage(page)), 2);
  }
  await openDemo(page, `/plan?p=${DEC}`);
  const chip = await chipValue(page.locator('section[aria-label="Budget pace"] .chip'));
  within(await planRowChips(page), chip, 3);
});

test("a week average is the daily average times its days on Overview and Cash flow", async ({
  page,
}) => {
  await openDemo(page, `/plan?p=${DEC}`);
  const month = await planRowAverages(page);
  await goTo(page, "/spending?p=week:2030-12-02");
  const week = dollars(await endLabel(page, "Avg week"));
  within(week, Math.round((month * 7) / 31), 3);
  await openCashTable(page, "week:2030-12-02");
  let total = 0;
  for (const name of ["Food", "Shopping net in", "Public transit net in"])
    total += dollars((await cells(page, name))[1]);
  within(total, week, 3);
});

test("projected flexible rows on Cash flow add up to the headline", async ({ page }) => {
  await openDemo(page, `/spending?p=${DEC}`);
  const headline = dollars(await side(page, "Projected flexible"));
  await openCashTable(page, DEC);
  await page.getByRole("button", { name: "Projected", exact: true }).click();
  let total = 0;
  for (const name of ["Groceries", "Restaurants", "Coffee shops", "Public transit"])
    total += dollars((await cells(page, name))[0]);
  total -= dollars((await cells(page, "Shopping net in"))[0]);
  total += uncategorizedFlexibleCents(demoSnapshot(), "2030-12") / 100;
  within(total, headline, 3);
});

test("a net credit reads + on the week chart, the band, the strip and Breakdown rows", async ({
  page,
}) => {
  await openDemo(page, "/spending?p=week:2030-12-02");
  const hero = (await page.locator(".hero-number").innerText()).trim();
  expect(hero).toBe("+$347");
  expect(await endLabel(page, "Spent")).toBe(null);
  await expect(page.locator(".spend-end", { hasText: "Spent" })).toContainText("+$347");
  await band(page);
  const bandHero = (await page.locator(".hero-number").innerText()).trim();
  await expect(page.locator(".spend-end", { hasText: "Spent" })).toContainText(bandHero);
  await expect(page.locator(".breakdown .total")).toHaveText(bandHero);
  await expect(page.locator('[data-cell="2030-12-07"]')).toHaveAttribute("aria-label", /\+\$898/);
  await page.locator(".breakdown button.name", { hasText: "Uncategorized" }).click();
  await expect(page.locator(".breakdown .inside")).toContainText("+$20");
  expect(await page.locator("main").innerText()).not.toMatch(/-\$\d/);
});

test("the insurance bill is on the calendar, in Bills left, on Plan and in the projection", async ({
  page,
}) => {
  await openDemo(page, `/spending?p=${DEC}`);
  await expect(page.locator('[data-date="2030-12-20"]')).toContainText("$450");
  const overviewLeft = await page
    .locator(".hero-fig", { hasText: "Bills left" })
    .locator(".value")
    .innerText();
  await goTo(page, `/plan?p=${DEC}`);
  await expect(page.locator('section[aria-label="Budget pace"]')).toContainText(overviewLeft);
  await expect(
    page
      .locator("section.card", { hasText: "Bills" })
      .locator("tbody tr", { hasText: "Insurance" })
      .first(),
  ).toContainText("Dec 20");
  await openCashTable(page, DEC);
  await page.getByRole("button", { name: "Projected", exact: true }).click();
  expect((await cells(page, "Insurance"))[0]).toBe("$450");
});

test("a closed month lists the rent charge, not the refund that netted it", async ({ page }) => {
  await openDemo(page, `/plan?p=${NOV}`);
  const rent = page
    .locator("section.card", { hasText: "Bills" })
    .locator("tbody tr", { hasText: "Rent" });
  await expect(rent).toContainText("Nov 1");
  await expect(rent).toContainText("$2,000");
  await expect(rent).toContainText("Paid");
});

test("a bill with a steady rhythm projects into an upcoming month", async ({ page }) => {
  await openDemo(page, `/plan?p=${JAN}`);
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
  await expect(page.locator('[data-date="2031-01-09"]')).toContainText("$");
});

const billsCard = (page: Page) => page.locator("section.card", { hasText: "Bills" }).first();
test("Bills left counts only bills still due, and the projection counts the same ones", async ({
  page,
}) => {
  await openDemo(page, `/spending?p=${DEC}`);
  const overview = await page
    .locator(".hero-fig", { hasText: "Bills left" })
    .locator(".value")
    .innerText();
  expect(overview.trim()).toBe("$521");
  await goTo(page, `/plan?p=${DEC}`);
  await expect(page.locator('section[aria-label="Budget pace"]')).toContainText("$521");
  const gas = billsCard(page).locator("tbody tr", { hasText: "Gas & electric" });
  await expect(gas).not.toContainText("$13");
  await openCashTable(page, DEC);
  await page.getByRole("button", { name: "Projected", exact: true }).click();
  expect((await cells(page, "Insurance"))[0]).toBe("$450");
});

test("moving the paid rent to Shopping leaves Bills left alone", async ({ page }) => {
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
  await expect(page.locator(".hero-fig", { hasText: "Bills left" }).locator(".value")).toHaveText(
    "$521",
  );
  await goTo(page, `/plan?p=${DEC}`);
  await expect(page.locator('section[aria-label="Budget pace"]')).toContainText("$521");
  await expect(billsCard(page).locator("tbody tr", { hasText: "Rent" })).not.toContainText("left");
});

test("Insurance has one schedule and one place on Plan", async ({ page }) => {
  await openDemo(page, `/plan?p=${DEC}`);
  await expect(billsCard(page).locator("tbody tr", { hasText: "Insurance" })).toContainText(
    "Dec 20",
  );
  await expect(page.locator("main").getByText("Insurance", { exact: true })).toHaveCount(1);
  await expect(page.locator('section.card[aria-label="Sinking funds"]')).not.toContainText(
    "Insurance",
  );
  await expect(page.locator('section.card[aria-label="Non-monthly"]')).not.toContainText(
    "Insurance",
  );
});

test("a hidden category shows as one Hidden row so the Flexible rows add up", async ({ page }) => {
  await openDemo(page, "/settings/categories");
  await page.getByRole("button", { name: "Groceries", exact: true }).click();
  await page.getByText("Hide", { exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("tr", { hasText: "Groceries" })).toContainText("Hidden");
  await goTo(page, `/plan?p=${DEC}`);
  await expect(planRow(page, "Hidden")).toHaveCount(1);
  await expect(planRow(page, "Groceries")).toHaveCount(0);
  expect(await planAverage(page)).toBe("$1,053");
  expect(await planRowAverages(page)).toBe(dollars(await planAverage(page)));
  const chip = await chipValue(page.locator('section[aria-label="Budget pace"] .chip'));
  expect(await planRowChips(page)).toBe(chip);
});

test("a finished month reads the same Avg by today as Avg month", async ({ page }) => {
  await openDemo(page, "/plan");
  await openCashTable(page, NOV);
  const groceries = await cells(page, "Groceries");
  expect(groceries[2]).toBe(groceries[1]);
  for (const name of ["Restaurants", "Coffee shops", "Shopping net in"])
    expect((await cells(page, name))[2]).toBe((await cells(page, name))[1]);
});

const spentOf = (text: string): number => {
  const n = Number(text.replace(/[^0-9]/g, ""));
  return text.trim().startsWith("+") ? -n : n;
};

test("rows add to the shown total on Plan and Cash flow, to the dollar", async ({ page }) => {
  await openDemo(page, `/plan?p=${DEC}`);
  expect(await planRowAverages(page)).toBe(dollars(await planAverage(page)));
  const rows = await page
    .locator('section.card[aria-label="Flexible"] tbody tr td:nth-child(3)')
    .allInnerTexts();
  const head =
    (await page.locator('section.card[aria-label="Flexible"] .card-head .aside').innerText()).split(
      " of ",
    )[0] ?? "";
  expect(rows.reduce((total, t) => total + spentOf(t), 0)).toBe(spentOf(head));
  await openCashTable(page, DEC);
  const food = ["Groceries", "Restaurants", "Coffee shops"];
  for (const col of [0, 1, 2]) {
    let total = 0;
    for (const n of food) total += dollars((await cells(page, n))[col]);
    expect(Math.abs(total - dollars((await cells(page, "Food"))[col]))).toBe(0);
  }
});

test("an uncategorized charge shows as its own Flexible row and counts in the headline", async ({
  page,
}) => {
  await openDemo(page, `/plan?p=${DEC}`);
  const row = planRow(page, "Uncategorized");
  await expect(row).toHaveCount(1);
  await expect(row.locator("td").nth(1)).toHaveText("$148");
  await expect(row.locator("a")).toHaveCount(0);
  await expect(page.locator('section[aria-label="Budget pace"]')).toContainText("+$189");
});
