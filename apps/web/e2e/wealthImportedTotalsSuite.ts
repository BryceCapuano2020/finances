import { addDays } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { DEMO_TODAY, demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });
const card = (page: Page) => page.locator("section.networth");

const account = (id: string, type: string, balance: number) => ({
  ...demoSnapshot().accounts[0],
  id,
  name: id,
  type,
  balanceCents: balance,
  closedOn: undefined,
});

// Synthetic: totals only, then the split by account from SPLIT_AT days ago.
const imported = (ago: number, assets: number, debt: number) => ({
  date: addDays(DEMO_TODAY, -ago),
  cashCents: 0,
  investmentsCents: 0,
  otherCents: 0,
  assetsCents: assets,
  liabilitiesCents: debt,
  importedTotal: true,
});
const split = (ago: number, cash: number, investments: number, debt: number) => ({
  date: addDays(DEMO_TODAY, -ago),
  cashCents: cash,
  investmentsCents: investments,
  otherCents: 0,
  assetsCents: cash + investments,
  liabilitiesCents: debt,
});

const accounts = [
  account("c", "cash", 1_000_000),
  account("i", "investment", 2_000_000),
  account("d", "credit", -500_000),
];

const open = async (page: Page, points: unknown[], acc: unknown[], range = "ALL") =>
  openLive(page, `/wealth?range=${range}`, {
    "GET /api/snapshot": (r) => r.fulfill(json({ ...demoSnapshot(), accounts: acc })),
    "GET /api/net-worth": (r) => r.fulfill(json(points)),
  });

const mixed = [
  imported(300, 2_000_000, -300_000),
  imported(150, 2_500_000, -400_000),
  split(60, 900_000, 1_900_000, -450_000),
  split(0, 1_000_000, 2_000_000, -500_000),
];

export const defineImportedTotalsTests = () => {
  for (const width of [1440, 390]) {
    test.describe(`wealth before account history at ${width}`, () => {
      test.use({ viewport: { width, height: 900 } });

      test("draws a gray area before the split, then the bands, and no Other", async ({ page }) => {
        await open(page, mixed, accounts);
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
        await expect(c.locator(".value")).toHaveText("$25,000");
      });

      test("shows only net worth when the range is all before the split", async ({ page }) => {
        await open(
          page,
          [imported(30, 2_000_000, -300_000), imported(0, 2_200_000, -300_000)],
          accounts,
          "3M",
        );
        const c = card(page);
        await expect(c.locator("[data-band]")).toHaveCount(0);
        await expect(c.locator(".wealth-legend li")).toHaveText(["Net worth"]);
        await expect(c.locator(".hchart-end-name")).toHaveText(["Net worth"]);
        await expect(c.locator(".value")).toHaveText("$25,000");
      });

      test("tooltip and table show net worth only for an early date", async ({ page }) => {
        await open(page, mixed, accounts);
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
