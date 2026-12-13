import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const hash = (page: Page) => page.evaluate(() => window.location.hash);

const REDIRECTS: [string, string][] = [
  ["/", "#/spending"],
  ["/insights", "#/spending"],
  ["/transactions", "#/spending/transactions"],
  ["/budget", "#/plan"],
  ["/recurring", "#/plan"],
  ["/goals", "#/plan/goals"],
  ["/cash-flow", "#/spending?view=cashflow"],
  ["/accounts", "#/wealth"],
  ["/categories", "#/settings/categories"],
  ["/rules", "#/settings/rules"],
  ["/connections", "#/settings/connections"],
];

test.describe("old paths redirect and keep their query", () => {
  for (const [old, target] of REDIRECTS) {
    test(`${old} goes to ${target}`, async ({ page }) => {
      await page.goto(`/?demo#${old}?q=cafe&p=month:2030-10-01`);
      await page.locator("main h1").first().waitFor();
      expect(await hash(page)).toBe(
        `${target}${target.includes("?") ? "&" : "?"}q=cafe&p=month:2030-10-01`,
      );
    });
  }
  test("a bare old path redirects without a query", async ({ page }) => {
    await page.goto("/?demo#/budget");
    await page.locator("main h1").first().waitFor();
    expect(await hash(page)).toBe("#/plan");
  });
});

const ROOM_PAGES: { room: string; pages: [string, string][] }[] = [
  {
    room: "Spending",
    pages: [
      ["Overview", "#/spending"],
      ["Transactions", "#/spending/transactions"],
    ],
  },
  { room: "Review", pages: [["Review", "#/review"]] },
  {
    room: "Plan",
    pages: [
      ["Budget", "#/plan"],
      ["Goals", "#/plan/goals"],
    ],
  },
  { room: "Wealth", pages: [["Wealth", "#/wealth"]] },
];

const SETTINGS_PAGES: [string, string][] = [
  ["Categories", "#/settings/categories"],
  ["Rules", "#/settings/rules"],
  ["Connections", "#/settings/connections"],
];

const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

const subNav = (page: Page) => page.locator(".roomhead .segmented");

const desktopNav = (page: Page) => page.getByRole("navigation", { name: "Main" });

const walkSubPages = async (page: Page, pages: [string, string][], from = subNav(page)) => {
  if (pages.length < 2) return;
  for (const [label, target] of pages) {
    await from.getByRole("link", { name: new RegExp(`^${label}`) }).click();
    await expect.poll(() => hash(page)).toBe(target);
    await expect(page.locator("main h1").first()).toBeVisible();
    await noOverflow(page);
  }
};

test.describe("sidebar at 1440px", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const { room, pages } of ROOM_PAGES) {
    test(`${room} and its pages are reachable`, async ({ page }) => {
      await openDemo(page, "/review");
      const nav = page.getByRole("navigation", { name: "Main" });
      await nav.getByRole("link", { name: new RegExp(`^${room}`) }).click();
      await expect.poll(() => hash(page)).toBe(pages[0]?.[1]);
      await expect(nav.getByRole("link", { name: new RegExp(`^${room}`) })).toHaveAttribute(
        "aria-current",
        pages.length > 1 ? "true" : "page",
      );
      await expect(subNav(page)).toBeHidden();
      await walkSubPages(page, pages, nav.locator(".nav-pages"));
    });
  }

  test("Settings and its pages are reachable", async ({ page }) => {
    await openDemo(page, "/spending");
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Settings/ })
      .click();
    await expect.poll(() => hash(page)).toBe("#/settings/categories");
    await walkSubPages(page, SETTINGS_PAGES, desktopNav(page).locator(".nav-pages"));
  });

  test("the gear is hidden on desktop", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(page.locator("main").getByRole("link", { name: "Settings" })).toBeHidden();
  });
});

test.describe("tab bar at 375px", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test("four room tabs and no More sheet", async ({ page }) => {
    await openDemo(page, "/spending");
    const bar = page.getByRole("navigation", { name: "Tabs" });
    await expect(bar.getByRole("link")).toHaveText([/Spending/, /Plan/, /Wealth/, /Review/]);
    await expect(page.getByRole("button", { name: "More" })).toHaveCount(0);
  });

  for (const { room, pages } of ROOM_PAGES) {
    test(`${room} and its pages are reachable`, async ({ page }) => {
      await openDemo(page, "/settings/rules");
      const bar = page.getByRole("navigation", { name: "Tabs" });
      await bar.getByRole("link", { name: new RegExp(room) }).click();
      await expect.poll(() => hash(page)).toBe(pages[0]?.[1]);
      await expect(bar.getByRole("link", { name: new RegExp(room) })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await walkSubPages(page, pages);
      await noOverflow(page);
    });
  }

  test("Settings opens from the gear and keeps its sub-nav", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.locator("main").getByRole("link", { name: "Settings" }).click();
    await expect.poll(() => hash(page)).toBe("#/settings/categories");
    await walkSubPages(page, SETTINGS_PAGES);
  });

  test("the gear is on every room", async ({ page }) => {
    for (const route of ["/review", "/plan", "/wealth", "/spending/transactions"]) {
      await openDemo(page, route);
      await expect(page.locator("main").getByRole("link", { name: "Settings" })).toBeVisible();
    }
  });
});

test("page titles follow the room", async ({ page }) => {
  await openDemo(page, "/plan");
  await expect(page).toHaveTitle("Budget | Plan | Finances");
  await openDemo(page, "/plan/goals");
  await expect(page).toHaveTitle("Goals | Plan | Finances");
  await openDemo(page, "/settings/rules");
  await expect(page).toHaveTitle("Rules | Settings | Finances");
});
