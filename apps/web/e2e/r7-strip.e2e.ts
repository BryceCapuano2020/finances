import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const controls = (page: Page) => page.locator(".period-controls");
const title = (page: Page) => page.locator("main h1").first();
const top = async (page: Page) => {
  await page.waitForTimeout(300);
  return Math.round((await controls(page).boundingBox())?.y ?? -1);
};

test.describe("period controls placement", () => {
  for (const route of ["/budget"]) {
    test(`${route} has the period controls on the title line and they never move`, async ({
      page,
    }) => {
      await openDemo(page, route);
      const before = await top(page);
      const heading = (await title(page).boundingBox())?.y ?? 0;
      expect(before).toBeLessThanOrEqual(heading);
      await controls(page).getByRole("button", { name: "Previous period" }).click();
      await controls(page).getByRole("button", { name: "Next period" }).click();
      await expect(controls(page)).toBeVisible();
      expect(Math.abs((await top(page)) - before)).toBeLessThan(3);
      await page.keyboard.press("Tab");
      expect(Math.abs((await top(page)) - before)).toBeLessThan(3);
    });
  }

  test("cash flow names its period", async ({ page }) => {
    await openDemo(page, "/spending?view=cashflow&p=month:2026-11-01");
    await expect(title(page)).toHaveText("November 2026");
  });
});

test.describe("period titles", () => {
  test("every kind names the year", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2026-12-01");
    await expect(title(page)).toHaveText("December 2026");
    await openDemo(page, "/spending?p=week:2026-12-07");
    await expect(title(page)).toHaveText("Dec 7 to Dec 13, 2026");
    await openDemo(page, "/spending?p=day:2026-12-09");
    await expect(title(page)).toHaveText("Wed, Dec 9, 2026");
    await openDemo(page, "/spending?p=year:2026-01-01");
    await expect(title(page)).toHaveText("2026");
    await openDemo(page, "/budget?p=month:2025-12-01");
    await expect(title(page)).toHaveText("December 2025");
  });
});

test.describe("period limits", () => {
  test("focus stays on Previous at the first limit", async ({ page }) => {
    await openDemo(page, "/budget?p=month:2025-12-01");
    const prev = controls(page).getByRole("button", { name: "Previous period" });
    await prev.focus();
    await page.keyboard.press("Enter");
    await expect(prev).toBeFocused();
    await expect(prev).toHaveAttribute("aria-disabled", "true");
  });
});

test.describe("plan is monthly", () => {
  test("offers Month only and opens the month holding a week, day or year", async ({ page }) => {
    await openDemo(page, "/budget?p=week:2026-11-25");
    await expect(controls(page).getByRole("group", { name: "Period" })).toHaveCount(0);
    await expect(controls(page).getByRole("button")).toHaveCount(2);
    await expect(title(page)).toHaveText("November 2026");
    await openDemo(page, "/budget?p=day:2026-11-20");
    await expect(title(page)).toHaveText("November 2026");
    await openDemo(page, "/budget?p=year:2026-01-01");
    await expect(title(page)).toHaveText("December 2026");
    await openDemo(page, "/budget?p=year:2025-01-01");
    await expect(title(page)).toHaveText("December 2025");
  });
});

test.describe("calendar and day list", () => {
  test("weeks start on Monday", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(page.locator(".cal-head span").first()).toHaveText("Mon");
    const first = page.locator(".cal-grid > *").first();
    await expect(first).toHaveClass(/cal-blank/);
    await expect(page.locator('.cal-day[data-date="2026-12-01"]')).toBeVisible();
    const sun = await page.locator('.cal-day[data-date="2026-12-06"]').boundingBox();
    const mon = await page.locator('.cal-day[data-date="2026-12-07"]').boundingBox();
    expect(sun?.x ?? 0).toBeGreaterThan(mon?.x ?? 0);
  });

  test("a calendar pick in Day mode moves the period and the list agrees", async ({ page }) => {
    await openDemo(page, "/spending?p=day:2026-12-05");
    await page.locator('.cal-day[data-date="2026-12-08"]').click();
    await expect(page).toHaveURL(/p=day:2026-12-08/);
    await expect(title(page)).toHaveText("Tue, Dec 8, 2026");
    await expect(page.locator(".day-list h2")).toHaveText("Tue, Dec 8");
  });

  test("a week lists every day of the week and marks it", async ({ page }) => {
    await openDemo(page, "/spending?p=week:2026-11-30");
    await expect(page.locator('.cal-day[aria-pressed="true"]')).toHaveCount(7);
    await expect(page.locator(".day-list h2").first()).toHaveText("Sun, Dec 6");
    await expect(page.locator(".day-list h2").last()).toHaveText("Mon, Nov 30");
  });

  test("a year has no month calendar or day list and shows its total once", async ({ page }) => {
    await openDemo(page, "/spending?p=year:2026-01-01");
    await expect(page.locator(".hero-number")).toBeVisible();
    await expect(page.locator(".calendar")).toHaveCount(0);
    await expect(page.locator(".day-list")).toHaveCount(0);
    const total = (await page.locator(".hero-number").innerText()).trim();
    expect((await page.locator("main").innerText()).split(total).length - 1).toBe(1);
  });

  test("pay stays out of the Transfers group", async ({ page }) => {
    await openDemo(page, "/spending?p=day:2026-12-02");
    const list = page.locator(".day-list");
    await expect(list).toContainText("Northwind Payroll");
    await expect(list.getByRole("button", { name: /Transfers/ })).toHaveCount(0);
    await openDemo(page, "/spending?p=day:2026-12-07");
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
      .locator('.cal-day[data-date="2026-12-12"]')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe("rgba(0, 0, 0, 0)");
  });
});
