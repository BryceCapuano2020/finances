import { demoSnapshot, type Snapshot, type Transaction } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { serve } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const base = demoSnapshot();
const category = (id: string, name: string, variability: "flexible" | "fixed") => ({
  id,
  name,
  group: "Living",
  kind: "expense" as const,
  variability,
  rollover: false,
  emoji: "",
  disabled: false,
});
const spend = (categoryId: string, cents: number): Transaction => ({
  id: `one-${categoryId}`,
  accountId: base.accounts[0]?.id ?? "",
  date: "2026-12-03",
  amountCents: -cents,
  merchant: `Shop ${categoryId}`,
  rawDescription: `SHOP ${categoryId}`,
  categoryId,
  notes: "",
  pending: false,
  reviewed: true,
});
const uneven: Snapshot = {
  ...base,
  categories: [
    category("a", "Coffee", "flexible"),
    category("b", "Snacks", "flexible"),
    category("c", "Water", "fixed"),
    category("d", "Power", "fixed"),
  ],
  transactions: [spend("a", 1_030), spend("b", 1_030), spend("c", 1_090), spend("d", 1_090)],
  budget: [{ month: "2026-12", categoryId: "a", plannedCents: 5_000, rolloverCents: 0 }],
  schedule: [],
  recurring: [],
  paybackLinks: [],
  transferPairs: [],
};

const open = async (page: Page, path: string) => {
  await page.clock.install({ time: new Date("2026-12-10T12:00:00Z") });
  await page.route("**/api/**", async (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname === "/api/snapshot") await r.fulfill({ json: uneven });
    else if (pathname === "/api/transactions") await r.fulfill({ json: uneven.transactions });
    else await serve(r);
  });
  await page.goto(path);
  await page.locator("main h1, main h2").first().waitFor();
};

for (const width of [1440, 390]) {
  test.describe(`one flexible figure at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("Overview shows Budget's figure, with what is left and the year", async ({ page }) => {
      await open(page, "/#/spending");
      const hero = page.locator('section[aria-label="Spending pace"]');
      await expect(hero.locator(".hero-number")).toHaveText("$20");
      await expect(hero).toContainText("$30 to spend");
      await expect(
        page.locator('section[aria-label="Year"] .year-bar[aria-label^="Dec"]'),
      ).toHaveAttribute("aria-label", "Dec 2026 $20");
    });

    test("Budget's tile and Review's done card show the same", async ({ page }) => {
      await open(page, "/#/budget");
      const tile = page.locator('section[aria-label="Budget pace"] .tile').first();
      await expect(tile).toContainText("Flexible$20");
      await page.goto("/#/review");
      await expect(page.locator(".rv-done")).toContainText("Spent$20");
    });
  });
}
