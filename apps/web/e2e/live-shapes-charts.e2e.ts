import { type Account, investmentPerformance } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

const tx = (
  id: string,
  categoryId: string | null,
  amountCents: number,
  date: string,
  over = {},
) => ({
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
  ...over,
});

const smallCategories = Array.from({ length: 12 }, (_, i) => ({
  id: `tiny${i}`,
  name: `Small thing ${i}`,
  group: i % 2 === 0 ? "Lifestyle" : "Food",
  kind: "expense" as const,
  variability: "flexible" as const,
  rollover: false,
  emoji: "",
  disabled: false,
}));

const midMonthSnapshot = () => {
  const base = demoSnapshot();
  return {
    ...base,
    categories: [...base.categories, ...smallCategories],
    transactions: [
      tx("i1", "paycheck", 600000, "2026-09-05"),
      tx("i2", "paycheck", 600000, "2026-10-05"),
      tx("i3", "paycheck", 600000, "2026-11-05"),
      tx("rent", "rent", -120000, "2026-12-01"),
      tx("food", "groceries", -30000, "2026-12-03"),
      tx("pend", "groceries", -2550, "2026-12-04", { pending: true }),
      tx("refund", "groceries", 1500, "2026-12-05"),
      tx("move", "transfer", -50000, "2026-12-06"),
      tx("skip", "shopping", -9900, "2026-12-07", { countAsSpending: false }),
      ...smallCategories.map((c, i) => tx(`s${i}`, c.id, -(300 + i * 40), "2026-12-08")),
    ],
  };
};

const open = (page: Page, route: string) =>
  openLive(page, route, { "GET /api/snapshot": (r) => r.fulfill(json(midMonthSnapshot())) });

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test.describe(`live shapes at ${size.width}px`, () => {
    test.use({ viewport: size });

    test("sankey labels never overlap", async ({ page }) => {
      await open(page, "/plan/cash-flow");
      await page.getByRole("button", { name: "Categories" }).click();
      await expect(page.locator("svg.sankey .sankey-label").first()).toBeVisible();
      const boxes = await page.locator("svg.sankey text").evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
        }),
      );
      expect(boxes.length).toBeGreaterThan(14);
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const apart = a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
          const sideways = a.right <= b.left || b.right <= a.left;
          expect(apart || sideways).toBe(true);
        }
      }
    });

    test("before income lands the shortfall is From savings, Spent matches the groups, and the hub shows no second figure (check 12)", async ({
      page,
    }) => {
      await open(page, "/spending?view=cashflow");
      const chart = page.locator("svg.sankey");
      await expect(chart.locator(".sankey-node[data-id='hub']")).toHaveAttribute(
        "aria-label",
        /Money in/,
      );
      await expect(chart.locator(".sankey-node[data-id='fromSavings']")).toHaveAttribute(
        "aria-label",
        /From savings/,
      );
      await expect(chart).not.toContainText("Expected income");
      const tile = (name: string) =>
        name === "Saved"
          ? page.locator(".hero-lead .hero-number")
          : page.locator(".hero-stats .hero-fig").filter({ hasText: name }).locator(".value");
      await expect(tile("Saved")).toHaveText("-");
      await expect(tile("Saving rate")).toHaveText("-");
      const spent = (await tile("Spent").innerText()).trim();
      const hub = chart.locator(".sankey-node[data-id='hub']");
      await expect(hub).toHaveAttribute("aria-label", new RegExp(spent.replace(/[$]/g, "\\$")));
      await expect(hub.locator(".sankey-value")).not.toContainText("$");
    });

    const lateHistory = (deposits: Partial<Account>) => {
      const account = (id: string, balanceCents: number) => ({
        ...deposits,
        id,
        source: "plaid" as const,
        externalId: id,
        name: `Brokerage Account (...${id})`,
        institution: "Test Broker",
        type: "investment" as const,
        subtype: "brokerage",
        balanceCents,
        updatedAt: "2026-12-10T00:00:00Z",
      });
      const bal = (accountId: string, date: string, balanceCents: number) => ({
        accountId,
        date,
        balanceCents,
      });
      return investmentPerformance(
        {
          accounts: [account("a1b2", 1_100_000), account("c3d4", 400_000)],
          balances: [
            bal("a1b2", "2026-03-01", 1_000_000),
            bal("a1b2", "2026-06-01", 1_040_000),
            bal("a1b2", "2026-12-08", 1_050_000),
          ],
          flows: [{ accountId: "a1b2", date: "2026-06-01", amountCents: 40_000 }],
          prices: [
            { symbol: "SPY", date: "2025-12-28", closeCents: 40_000 },
            { symbol: "SPY", date: "2026-06-03", closeCents: 44_000 },
            { symbol: "SPY", date: "2026-12-01", closeCents: 46_000 },
          ],
        },
        "2025-12-10",
        "2026-12-10",
      );
    };

    const section = async (page: Page, deposits: Partial<Account>) => {
      const payload = lateHistory(deposits);
      await openLive(page, "/wealth", {
        "GET /api/investments/performance": (r) => r.fulfill(json(payload)),
      });
      const s = page.locator('section[aria-label="Investment performance"]');
      await expect(s.locator(".hchart-line")).toHaveCount(1);
      return s;
    };

    test("investments with late history, a partial last day and early SPY prices render clean", async ({
      page,
    }) => {
      const s = await section(page, {
        depositsKnownSince: "2024-12-10",
        depositsCheckedOn: "2026-12-10",
      });
      await expect(s.locator(".tile").filter({ hasText: /^Return/ })).toContainText("%");
      await expect(s.locator(".tile").filter({ hasText: "SPY return" })).toContainText("%");
      const spy = s.locator("svg").getByText(/^SPY/).last();
      await expect(spy).not.toContainText("$0");
    });

    test("investments with no known deposit date show no return and render clean", async ({
      page,
    }) => {
      const s = await section(page, {});
      await expect(s.locator(".tile").filter({ hasText: /^Return/ })).toHaveCount(0);
      await expect(s).not.toContainText(/NaN|undefined|null|Infinity/);
      expect(await s.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
    });
  });
}
