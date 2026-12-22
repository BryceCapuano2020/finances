import { addDays, netWorthSeries } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { importedHistory } from "../../../packages/core/src/testkit/imported-history.ts";
import { DEMO_TODAY, demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });
const card = (page: Page) => page.locator("section.networth");

// The snapshot's accounts and the points the /net-worth route would answer for them.
const { accounts, balances } = importedHistory();
const series = netWorthSeries({ accounts, balances, transactions: [] }, "2000-01-01", DEMO_TODAY, {
  backfill: true,
  liveEnd: true,
});

// Accounts begin after today, so no visible day has a split.
const early = (ago: number, cents: number) => ({
  date: addDays(DEMO_TODAY, -ago),
  cashCents: 0,
  investmentsCents: 0,
  otherCents: cents,
  assetsCents: cents,
  liabilitiesCents: 0,
});
const notStarted = [
  ...accounts.filter((a) => a.closedOn).map((a) => ({ ...a, closedOn: addDays(DEMO_TODAY, 1) })),
  { ...accounts[0], id: "car", name: "car", closedOn: undefined, balanceCents: 2_500_000 },
];

const open = async (page: Page, points: unknown[], acc: unknown[], range = "ALL") =>
  openLive(page, `/wealth?range=${range}`, {
    "GET /api/snapshot": (r) => r.fulfill(json({ ...demoSnapshot(), accounts: acc })),
    "GET /api/net-worth": (r) => r.fulfill(json(points)),
  });

export const defineImportedTotalsTests = () => {
  for (const width of [1440, 390]) {
    test.describe(`wealth before account history at ${width}`, () => {
      test.use({ viewport: { width, height: 900 } });

      test("draws a gray area before the split, then the bands, and no Other", async ({ page }) => {
        await open(page, series, accounts);
        const c = card(page);
        await expect(c.locator(".wealth-unsplit")).toHaveCount(1);
        await expect(c.locator('[data-band="cash"] path')).toHaveCount(2);
        await expect(c.locator('[data-band="other"]')).toHaveCount(0);
        await expect(c.locator(".wealth-legend li")).toHaveText([
          "Cash",
          "Investments",
          "Debt",
          "Net worth",
        ]);
        await expect(c.locator(".hchart-end-name")).toHaveText([
          "Cash",
          "Investments",
          "Debt",
          "Net worth",
        ]);
        await expect(c.locator(".value")).toHaveText("$28,000");
        await expect(c.getByRole("img", { name: /^Up \$14,000 (over ALL|since )/ })).toBeVisible();
      });

      test("shows only net worth when the range is all before the split", async ({ page }) => {
        await open(page, [early(30, 1_700_000), early(0, 2_500_000)], notStarted, "3M");
        const c = card(page);
        await expect(c.locator("[data-band]")).toHaveCount(0);
        await expect(c.locator(".wealth-legend li")).toHaveText(["Net worth"]);
        await expect(c.locator(".hchart-end-name")).toHaveText(["Net worth"]);
        await expect(c.locator(".value")).toHaveText("$25,000");
      });

      test("tooltip and table show net worth only for an early date", async ({ page }) => {
        await open(page, series, accounts);
        const c = card(page);
        const svg = c.locator(".hchart svg");
        const box = await svg.boundingBox();
        const left = Number(await svg.getAttribute("data-margin-left"));
        const plotW = Number(await svg.getAttribute("data-plot-w"));
        await page.mouse.move((box?.x ?? 0) + left + plotW * 0.02, (box?.y ?? 0) + 60);
        const tip = c.locator(".wealth-tip");
        await expect(tip).toBeVisible();
        await expect(tip.locator("[data-row]")).toHaveCount(1);
        await expect(tip.locator('[data-row="net"]')).toContainText("Net worth");
        await expect(tip).not.toContainText("$0");
        await page.mouse.move(5, 5);

        await c.getByRole("button", { name: "Table" }).click();
        const oldest = c.locator("tbody tr").last();
        const cells = await oldest.locator("td").allInnerTexts();
        expect(cells.slice(0, -1)).toEqual(["", "", ""]);
        expect(cells.at(-1)).toMatch(/^\$/);
        const newest = await c.locator("tbody tr").first().locator("td").allInnerTexts();
        expect(newest.every((t) => t.startsWith("$"))).toBe(true);
      });
    });
  }
};
