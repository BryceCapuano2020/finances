import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test.setTimeout(120_000);

const COUNT = 20_000;
const SCREEN_MS = 15_000;
const DAY_MS = 86_400_000;

// Synthetic ledger: spending, transfer pairs, person credits and unreviewed rows.
const heavySnapshot = () => {
  const demo = demoSnapshot();
  const template = demo.transactions[0];
  const spendCategories = demo.categories.filter((c) => c.kind === "expense").map((c) => c.id);
  if (!template || spendCategories.length === 0) throw new Error("fixture changed");
  const end = Date.UTC(2030, 11, 10);
  const row = (id: string, i: number, over: object) => ({
    ...template,
    id,
    pending: false,
    reviewed: true,
    countAsSpending: undefined,
    date: new Date(end - Math.floor(i / 30) * DAY_MS).toISOString().slice(0, 10),
    ...over,
  });
  const generated = Array.from({ length: COUNT }, (_, i) => {
    const cents = 1000 + (i % 400) * 25;
    if (i % 10 === 0)
      return [
        row(`h${i}-out`, i, {
          accountId: "checking",
          amountCents: -cents,
          categoryId: "transfer",
          merchant: "Move",
        }),
        row(`h${i}-in`, i, {
          accountId: "card1",
          amountCents: cents,
          categoryId: "transfer",
          merchant: "Move",
        }),
      ];
    if (i % 10 === 1)
      return [
        row(`h${i}`, i, {
          accountId: "checking",
          amountCents: 1000 + (i % 50) * 100,
          categoryId: null,
          merchant: `Friend ${i % 40} Smith`,
          rawDescription: "Venmo from Friend dinner",
          reviewed: false,
        }),
      ];
    return [
      row(`h${i}`, i, {
        accountId: i % 2 ? "checking" : "card1",
        amountCents: -cents,
        categoryId: spendCategories[i % spendCategories.length],
        merchant: `Shop ${i % 300}`,
        rawDescription: `SHOP ${i % 300}`,
        reviewed: i % 5 !== 0,
      }),
    ];
  }).flat();
  return { ...demo, transactions: [...demo.transactions, ...generated] };
};

const heavy = {
  "GET /api/snapshot": (r: import("@playwright/test").Route) =>
    r.fulfill({ json: heavySnapshot() }),
};

test("Spending shows its hero within 15 s with 20,000 transactions", async ({ page }) => {
  await openLive(page, "/spending", heavy);
  await expect(page.locator("section.hero h2").first()).toBeVisible({ timeout: SCREEN_MS });
});

test("Review shows its queue within 15 s with 20,000 transactions", async ({ page }) => {
  await openLive(page, "/review", heavy);
  await expect(page.locator(".rv-count, .rv-card, .rv-done").first()).toBeVisible({
    timeout: SCREEN_MS,
  });
});
