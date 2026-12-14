import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const strip = (page: Page) => page.locator('section[aria-label="Year strip"]');
const cell = (page: Page, date: string) => strip(page).locator(`rect[data-cell="${date}"]`);
const kind = (page: Page, name: string) => strip(page).getByRole("button", { name, exact: true });
const title = (page: Page) => page.locator("main h1").first();
const top = async (page: Page) => {
  await page.waitForTimeout(300);
  return Math.round((await strip(page).boundingBox())?.y ?? -1);
};

test.describe("strip placement", () => {
  for (const route of ["/spending", "/spending?view=cashflow", "/plan"]) {
    test(`${route} has the strip first and it never moves`, async ({ page }) => {
      await openDemo(page, route);
      const before = await top(page);
      const heading = (await title(page).boundingBox())?.y ?? 0;
      expect(before).toBeLessThan(heading);
      await cell(page, "2030-12-05").click();
      await expect(strip(page)).toBeVisible();
      expect(Math.abs((await top(page)) - before)).toBeLessThan(3);
      await page.keyboard.press("Tab");
      expect(Math.abs((await top(page)) - before)).toBeLessThan(3);
    });
  }

  test("a day with many rows leaves the strip where it was", async ({ page }) => {
    await openDemo(page, "/spending");
    const before = await top(page);
    await kind(page, "Day").click();
    await cell(page, "2030-12-03").click();
    expect(Math.abs((await top(page)) - before)).toBeLessThan(3);
  });

  test("cash flow names its period", async ({ page }) => {
    await openDemo(page, "/spending?view=cashflow&p=month:2030-11-01");
    await expect(title(page)).toHaveText("November 2030");
  });
});

test.describe("strip fits the width", () => {
  for (const width of [1024, 1440, 1920]) {
    test(`the last week column is inside the strip at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openDemo(page, "/spending");
      const last = await cell(page, "2030-12-31").boundingBox();
      const first = await cell(page, "2030-01-01").boundingBox();
      const box = await strip(page).locator(".strip-scroll").boundingBox();
      if (!(last && first && box)) throw new Error("strip cells missing");
      expect(first.x).toBeGreaterThanOrEqual(box.x - 1);
      expect(last.x + last.width).toBeLessThanOrEqual(box.x + box.width + 1);
      expect(last.x + last.width).toBeGreaterThan(box.x + box.width - 12);
      expect(last.height).toBeLessThanOrEqual(14);
    });
  }
});

test.describe("period titles", () => {
  test("every kind names the year", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2030-12-01");
    await expect(title(page)).toHaveText("December 2030");
    await openDemo(page, "/spending?p=week:2030-12-02");
    await expect(title(page)).toHaveText("Dec 2 to Dec 8, 2030");
    await openDemo(page, "/spending?p=day:2030-12-09");
    await expect(title(page)).toHaveText("Mon, Dec 9, 2030");
    await openDemo(page, "/spending?p=year:2030-01-01");
    await expect(title(page)).toHaveText("2030");
    await openDemo(page, "/plan?p=month:2029-12-01");
    await expect(title(page)).toHaveText("December 2029");
  });
});

test.describe("strip cells", () => {
  test("a cell picks the period of the chosen kind and hover outlines it", async ({ page }) => {
    await openDemo(page, "/spending");
    await kind(page, "Week").click();
    await cell(page, "2030-12-04").hover();
    await expect(strip(page).locator(".heat-cell.hover")).toHaveCount(7);
    await cell(page, "2030-12-04").click();
    await expect(page).toHaveURL(/p=week:2030-12-02/);
    await expect(strip(page).locator(".heat-cell.selected")).toHaveCount(7);
    await expect(strip(page).locator(".heat-week")).toHaveCount(0);
    await kind(page, "Month").click();
    await cell(page, "2030-12-04").hover();
    await expect(strip(page).locator(".heat-cell.hover")).toHaveCount(31);
  });

  test("the month outline wraps only its own days", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(strip(page).locator(".heat-cell.selected")).toHaveCount(31);
    await expect(cell(page, "2030-11-30")).not.toHaveClass(/selected/);
  });

  test("the center of a future cell picks it", async ({ page }) => {
    await openDemo(page, "/spending");
    await kind(page, "Day").click();
    await cell(page, "2030-12-20").click();
    await expect(page).toHaveURL(/p=day:2030-12-20/);
  });

  test("cells carry a label and out of range cells are disabled", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2029-12-01");
    await expect(cell(page, "2029-12-05")).toHaveAttribute("aria-label", /Wed, Dec 5, \$/);
    await expect(cell(page, "2029-03-05")).toHaveAttribute("aria-disabled", "true");
    await cell(page, "2029-03-05").click({ force: true });
    await expect(page).toHaveURL(/p=month:2029-12-01/);
    await expect(strip(page).getByRole("button", { name: "Mar", exact: true })).toBeDisabled();
  });

  test("arrow keys move between cells and Enter picks", async ({ page }) => {
    await openDemo(page, "/spending");
    await kind(page, "Day").click();
    await cell(page, "2030-12-10").focus();
    await page.keyboard.press("ArrowDown");
    await expect(cell(page, "2030-12-11")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(cell(page, "2030-12-04")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/p=day:2030-12-04/);
  });

  test("focus stays on Previous at the first limit", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2029-12-01");
    const prev = strip(page).getByRole("button", { name: "Previous period" });
    await prev.focus();
    await page.keyboard.press("Enter");
    await expect(prev).toBeFocused();
    await expect(prev).toHaveAttribute("aria-disabled", "true");
  });

  test("the first week of a year stays in that year", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2030-12-01");
    await kind(page, "Week").click();
    await cell(page, "2030-01-02").click();
    await expect(strip(page).getByRole("heading", { name: "2030" })).toBeVisible();
    await expect(title(page)).toHaveText("Dec 31, 2029 to Jan 6, 2030");
  });

  test("the total is labelled and the legend has a no spend swatch", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(strip(page).getByText("Year total")).toBeVisible();
    await expect(strip(page).locator(".swatch")).toHaveCount(5);
  });
});

test.describe("plan is monthly", () => {
  test("offers Month only and opens the month holding a week, day or year", async ({ page }) => {
    await openDemo(page, "/plan?p=week:2030-11-25");
    await expect(strip(page).getByRole("group", { name: "Period" }).getByRole("button")).toHaveText(
      ["Month"],
    );
    await expect(title(page)).toHaveText("November 2030");
    await openDemo(page, "/plan?p=day:2030-11-20");
    await expect(title(page)).toHaveText("November 2030");
    await openDemo(page, "/plan?p=year:2030-01-01");
    await expect(title(page)).toHaveText("December 2030");
    await openDemo(page, "/plan?p=year:2029-01-01");
    await expect(title(page)).toHaveText("December 2029");
  });
});

test.describe("calendar and day list", () => {
  test("weeks start on Monday", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(page.locator(".cal-head span").first()).toHaveText("Mon");
    const first = page.locator(".cal-grid > *").first();
    await expect(first).toHaveClass(/cal-blank/);
    await expect(page.locator('.cal-day[data-date="2030-12-01"]')).toBeVisible();
    const sun = await page.locator('.cal-day[data-date="2030-12-01"]').boundingBox();
    const mon = await page.locator('.cal-day[data-date="2030-12-02"]').boundingBox();
    expect(sun?.x ?? 0).toBeGreaterThan(mon?.x ?? 0);
  });

  test("a calendar pick in Day mode moves the period and the list agrees", async ({ page }) => {
    await openDemo(page, "/spending?p=day:2030-12-05");
    await page.locator('.cal-day[data-date="2030-12-08"]').click();
    await expect(page).toHaveURL(/p=day:2030-12-08/);
    await expect(title(page)).toHaveText("Sun, Dec 8, 2030");
    await expect(page.locator(".day-list h2")).toHaveText("Sun, Dec 8");
  });

  test("a week lists every day of the week and marks it", async ({ page }) => {
    await openDemo(page, "/spending?p=week:2030-12-02");
    await expect(page.locator('.cal-day[aria-pressed="true"]')).toHaveCount(7);
    await expect(page.locator(".day-list h2").first()).toHaveText("Sun, Dec 8");
    await expect(page.locator(".day-list h2").last()).toHaveText("Mon, Dec 2");
  });

  test("a year shows the calendar of the month that holds today", async ({ page }) => {
    await openDemo(page, "/spending?p=year:2030-01-01");
    await expect(page.locator('.cal-day[data-date="2030-12-09"]')).toBeVisible();
    await expect(page.locator('.cal-day[data-date="2030-11-20"]')).toHaveCount(0);
  });

  test("pay stays out of the Transfers group", async ({ page }) => {
    await openDemo(page, "/spending?p=day:2030-12-02");
    const list = page.locator(".day-list");
    await expect(list).toContainText("Northwind Payroll");
    await expect(list.getByRole("button", { name: /Transfers/ })).toHaveCount(0);
    await openDemo(page, "/spending?p=day:2030-12-07");
    const group = page.locator(".day-list").getByRole("button", { name: /Transfers/ });
    await group.click();
    const amount = await group.locator(".num").last().boundingBox();
    const row = await page.locator(".day-list .total").boundingBox();
    expect(
      Math.abs((amount?.x ?? 0) + (amount?.width ?? 0) - 40 - ((row?.x ?? 0) + (row?.width ?? 0))),
    ).toBeLessThan(80);
    const child = await page.locator(".day-list .inside li").first().boundingBox();
    const head = await group.boundingBox();
    expect(child?.x ?? 0).toBeGreaterThan((head?.x ?? 0) + 10);
  });

  test("a future day with a bill lists it", async ({ page }) => {
    await openDemo(page, "/spending");
    const due = page.locator(".cal-day.future:has(.cal-bill)").first();
    await due.click();
    await expect(page.locator(".day-list .tag", { hasText: "Due" }).first()).toBeVisible();
  });

  test("future days are outlined, not filled", async ({ page }) => {
    await openDemo(page, "/spending");
    const bg = await page
      .locator('.cal-day[data-date="2030-12-12"]')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe("rgba(0, 0, 0, 0)");
  });
});
