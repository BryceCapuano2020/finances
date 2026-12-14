import { expect, type Page, test } from "@playwright/test";
import { demoInvestments, demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const tx = (id: string, categoryId: string, amountCents: number, date: string) => ({
  id,
  accountId: "checking",
  date,
  amountCents,
  merchant: "Corner Cafe",
  rawDescription: "CORNER CAFE",
  categoryId,
  notes: "",
  pending: false,
  reviewed: true,
});

const creditSnapshot = () => ({
  ...demoSnapshot(),
  transactions: [
    tx("c1", "restaurants", -10000, "2030-12-02"),
    tx("c2", "restaurants", 6000, "2030-12-06"),
    tx("c3", "restaurants", 6000, "2030-12-07"),
    tx("c4", "groceries", -3000, "2030-12-03"),
  ],
});

const serveSnapshot = (page: Page, route: string) =>
  openLive(page, route, {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(creditSnapshot()) }),
  });

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 800 },
]) {
  test.describe(`at ${size.width}px`, () => {
    test.use({ viewport: size });

    test("cash flow follows the period in the hash", async ({ page }) => {
      await openDemo(page, "/plan/cash-flow");
      const expenses = page.locator(".tile").filter({ hasText: "Spent" }).locator(".value");
      const december = await expenses.innerText();
      await page.goto("/?demo#/plan/cash-flow?p=month:2030-11-01");
      await expect(expenses).not.toHaveText(december);
      await expect(page).toHaveURL(/#\/spending\?view=cashflow&p=month:2030-11-01/);
      await page.goto("/?demo#/plan/cash-flow?p=year:2030-01-01");
      await expect(page).toHaveURL(/p=year:2030-01-01/);
    });

    test("a net credit stays inside its category and never reads as income", async ({ page }) => {
      await serveSnapshot(page, "/plan/cash-flow");
      const chart = page.locator("svg.sankey");
      await expect(chart.locator(".sankey-node[data-id='hub']")).toHaveAttribute(
        "aria-label",
        /Money in/,
      );
      await expect(chart).toContainText("Food");
      await expect(chart.locator(".sankey-node[data-kind='income']")).toHaveCount(0);
      await expect(chart.locator(".sankey-node[data-id='in:restaurants']")).toHaveAttribute(
        "aria-label",
        /Restaurants net in/,
      );
    });

    test("the day list signs credits and a net-credit day shows its amount", async ({ page }) => {
      await serveSnapshot(page, "/spending");
      const creditDay = page.locator('.cal-day[data-date="2030-12-07"]');
      await expect(creditDay).toContainText("+$60");
      await expect(creditDay).toHaveAttribute("aria-label", /credited/);
      await creditDay.click();
      await expect(page.locator(".day-list li").first()).toContainText("+$60.00");
    });

    test("return shows a dash until there are 30 days of history", async ({ page }) => {
      const short = demoInvestments("2030-12-01", "2030-12-10");
      await openLive(page, "/wealth", {
        "GET /api/investments/performance": (r) =>
          r.fulfill({ contentType: "application/json", body: JSON.stringify(short) }),
      });
      const s = page.locator('section[aria-label="Investment performance"]');
      await expect(s.locator(".tile").filter({ hasText: "Return" }).first()).toContainText("-");
      await expect(s.locator(".tile").filter({ hasText: "SPY return" })).not.toContainText("%");
      await expect(s.locator(".tile").filter({ hasText: /^Return/ })).not.toContainText("%");
    });

    test("the backfill switch shows on demo and hides while Monarch is connected", async ({
      page,
    }) => {
      const sw = page.getByRole("switch", { name: /Include accounts before they connected/ });
      await openDemo(page, "/wealth");
      await expect(sw).toBeVisible();
      const live = demoSnapshot();
      const blocked = {
        ...live,
        accounts: live.accounts.map((a) => ({ ...a, source: "monarch", closedOn: undefined })),
      };
      await openLive(page, "/wealth", {
        "GET /api/snapshot": (r) =>
          r.fulfill({ contentType: "application/json", body: JSON.stringify(blocked) }),
        "GET /api/net-worth": respond(200, []),
      });
      await page.locator("main h1").waitFor();
      await expect(sw).toHaveCount(0);
    });
  });
}
