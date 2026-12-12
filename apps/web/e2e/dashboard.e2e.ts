import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const hero = (page: Page) => page.locator('section[aria-label="Spending pace"]');
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe("dashboard order and switch", () => {
  test("banner, switch, hero, figures, breakdown, calendar and day list in order", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    const top = async (sel: string) =>
      ((await page.locator(sel).first().boundingBox()) ?? { y: -1 }).y;
    const order = [
      ".banner",
      ".view-switch",
      ".hero-number",
      ".spend-chart",
      ".hero-stats",
      ".breakdown",
      ".calendar",
      ".day-list",
    ];
    const ys = await Promise.all(order.map(top));
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(new Set(ys).size).toBe(order.length);
    await expect(page.locator("aside")).toHaveCount(0);
  });

  test("the banner links to the review inbox and is amber only when broken", async ({ page }) => {
    await openDemo(page, "/spending");
    const banner = page.locator(".banner");
    await expect(banner).toHaveAttribute("href", "#/review");
    await expect(banner).toContainText("Needs you");
    expect(await banner.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(
      "rgb(251, 239, 217)",
    );
    await page.goto("/?demo#/settings/connections");
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Remove" }).nth(1).click();
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Spending/ })
      .click();
    await expect(page.locator(".banner")).not.toContainText("reconnect");
    expect(await page.locator(".banner").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(
      "rgb(239, 234, 252)",
    );
  });

  test("the switch keeps its choice in the URL and Spending is the default", async ({ page }) => {
    await openDemo(page, "/spending");
    const switcher = page.locator(".view-switch");
    await expect(switcher.getByRole("button", { name: "Spending" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await switcher.getByRole("button", { name: "Net worth" }).click();
    await expect(page).toHaveURL(/view=networth/);
    await expect(page.locator('section[aria-label="Net worth"]')).toBeVisible();
    await expect(hero(page)).toHaveCount(0);
    await switcher.getByRole("button", { name: "Cash flow" }).click();
    await expect(page).toHaveURL(/view=cashflow/);
    await expect(page.getByText("Income to categories")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Income to categories")).toBeVisible();
    await switcher.getByRole("button", { name: "Spending" }).click();
    await expect(page).not.toHaveURL(/view=/);
    await expect(hero(page)).toBeVisible();
  });
});

test.describe("hero", () => {
  test("shows a 56px 800 weight figure and the chart has no axes", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDemo(page, "/spending");
    const style = await hero(page)
      .locator(".hero-number")
      .evaluate((e) => {
        const cs = getComputedStyle(e);
        return { size: cs.fontSize, weight: cs.fontWeight };
      });
    expect(style).toEqual({ size: "56px", weight: "800" });
    await expect(hero(page).locator("svg text")).toHaveCount(0);
    await expect(hero(page).locator(".spend-key")).toContainText("Usual");
    await expect(hero(page).locator(".spend-key")).toContainText("Projected");
    await expect(hero(page).locator(".spend-halo")).toHaveCount(1);
  });

  test("keeps three figures in one row on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await openDemo(page, "/spending");
    const figs = hero(page).locator(".hero-fig");
    await expect(figs).toHaveCount(3);
    const tops = await figs.evaluateAll((els) =>
      els.map((e) => Math.round(e.getBoundingClientRect().top)),
    );
    expect(new Set(tops).size).toBe(1);
    await expect(figs.nth(1)).toContainText("Bills left");
    expect(await noOverflow(page)).toBe(true);
  });

  test("the breakdown shows the month total and keeps its bars on a phone", async ({ page }) => {
    await openDemo(page, "/spending");
    const breakdown = page.locator(".breakdown");
    await expect(breakdown.getByRole("heading", { name: "Breakdown" })).toBeVisible();
    await expect(breakdown.locator(".total")).toHaveText(/^\$[\d,]+$/);
    expect(await breakdown.locator("li").count()).toBeGreaterThan(2);
    await expect(breakdown.locator(".bar-track").first()).toBeVisible();
    await page.setViewportSize({ width: 375, height: 800 });
    await expect(breakdown.locator(".bar-track").first()).toBeVisible();
  });
});

test.describe("calendar", () => {
  test("shows today with a ring, shaded days and future bills", async ({ page }) => {
    await openDemo(page, "/spending");
    const cal = page.locator(".calendar");
    await expect(cal.locator(".cal-day.today")).toHaveCount(1);
    expect(await cal.locator(".cal-day.shade-3, .cal-day.shade-4").count()).toBeGreaterThan(0);
    const future = cal.locator(".cal-day:not(.out)", { has: page.locator(".cal-bill") });
    expect(await future.count()).toBeGreaterThan(0);
    await expect(future.last().locator(".cal-amt")).toContainText("$");
  });

  test("a rent day shades darkest and its cell ties to the day list", async ({ page }) => {
    await openDemo(page, "/spending");
    const rentDay = page.locator('.cal-day[data-date="2030-12-01"]');
    await expect(rentDay).toHaveClass(/shade-4/);
    await expect(rentDay.locator(".cal-bill")).toHaveCount(1);
    const cell = await rentDay.locator(".cal-amt").textContent();
    await rentDay.click();
    await expect(page.locator(".day-list .total")).toHaveText(cell ?? "missing");
    await expect(page.locator(".day-list")).toContainText("Maple Property Mgmt");
  });

  test("selects a day by mouse and shows its transactions", async ({ page }) => {
    await openDemo(page, "/spending");
    const day = page.locator('.cal-day[data-date="2030-12-05"]');
    await day.click();
    await expect(day).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".day-list h2")).toHaveText("Thu, Dec 5");
    expect(await page.locator(".day-list li").count()).toBeGreaterThan(0);
    await expect(page.locator(".day-list .total")).toHaveText(/^\$[\d,]+$/);
  });

  test("selects a day by keyboard", async ({ page }) => {
    await openDemo(page, "/spending");
    const today = page.locator('.cal-day[data-date="2030-12-10"]');
    await today.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator('.cal-day[data-date="2030-12-09"]')).toBeFocused();
    await expect(page.locator(".day-list h2")).toHaveText("Mon, Dec 9");
    await page.keyboard.press("ArrowUp");
    await expect(page.locator(".day-list h2")).toHaveText("Mon, Dec 2");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".day-list h2")).toHaveText("Tue, Dec 3");
  });

  test("has no horizontal overflow at 375px in any view", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    for (const view of ["", "?view=networth", "?view=cashflow"]) {
      await page.goto(`/?demo#/spending${view}`);
      await page.locator("main h1").first().waitFor();
      expect(await noOverflow(page), view).toBe(true);
    }
  });
});

test("Settings shows the rule chore count", async ({ page }) => {
  await openDemo(page, "/spending");
  await expect(page.locator(".nav a", { hasText: "Settings" }).locator(".badge")).toHaveText(
    /^\d+$/,
  );
  await openDemo(page, "/settings/rules");
  await expect(page.locator(".nav-pages a", { hasText: "Rules" }).locator(".badge")).toHaveText(
    /^\d+$/,
  );
});

test("the Settings badge opens the Rules page that holds the chores", async ({ page }) => {
  await openDemo(page, "/spending");
  const link = page.locator(".nav a", { hasText: "Settings" });
  await expect(link.locator(".badge")).toHaveText("1");
  await link.click();
  await expect(page).toHaveURL(/#\/settings\/rules/);
  await expect(page.locator(".nav-pages a", { hasText: "Rules" }).locator(".badge")).toHaveText(
    "1",
  );
});

test("a failed logo falls back to initials or the category icon", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const row = page.locator(".tx-block", { hasText: "Corner Market" }).first();
  await expect(row.locator("img.logo")).toHaveCount(1);
  await row.locator("img.logo").dispatchEvent("error");
  await expect(row.locator("img.logo")).toHaveCount(0);
  await expect(row.locator(".logo-initials svg")).toHaveCount(1);
});

for (const width of [1440, 375]) {
  test(`a day list row opens its transaction at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page, "/spending");
    await page.locator(".cal-day:has(.cal-amt:not(.muted))").first().click();
    const row = page.locator('section[aria-label="Selected day"] li a').first();
    const merchant = (await row.innerText()).split("\n")[0]?.trim() ?? "";
    await row.click();
    await expect(page).toHaveURL(/#\/spending\/transactions\?tx=/);
    await expect(page.locator(".drawer h2")).toHaveText(merchant);
  });
}

test("the banner's review and payback counts add up to the Review room", async ({ page }) => {
  await openDemo(page, "/spending");
  const banner = page.locator(".banner-labels");
  const count = async (pattern: RegExp) =>
    Number((await banner.getByText(pattern).textContent())?.match(/\d+/)?.[0] ?? 0);
  const total = (await count(/to review/)) + (await count(/payback/));
  await openDemo(page, "/review");
  await expect(page.getByText(new RegExp(`^1 of ${total}$`))).toBeVisible();
});
