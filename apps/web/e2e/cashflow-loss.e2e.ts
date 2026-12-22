import { cashFlowViews, DEMO_TODAY, demoSnapshot, formatDollars } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const month = DEMO_TODAY.slice(0, 7);

/** The demo with one charge larger than a month of pay, so the month runs at a loss. */
const lossSnapshot = () => {
  const snapshot = demoSnapshot();
  const charge = snapshot.transactions.find(
    (t) => t.date.startsWith(month) && t.amountCents < 0 && !t.pending && t.categoryId,
  );
  if (!charge) throw new Error("no charge to copy");
  const big = { ...charge, id: "big-charge", amountCents: -2_000_000 };
  return { ...snapshot, transactions: [big, ...snapshot.transactions] };
};

const views = cashFlowViews(lossSnapshot(), `${month}-01`, `${month}-31`, DEMO_TODAY);

const check = async (page: Page, cents: number) => {
  const lead = page.locator(".hero-lead");
  await expect(lead.locator(".label")).toHaveText("From savings");
  await expect(lead.locator(".hero-number")).toHaveText(formatDollars(cents));
  await expect(lead.locator(".hero-number")).not.toHaveClass(/pos|neg/);
  const row = page.locator(".flow-table tr", { has: page.locator("th", { hasText: /^From/ }) });
  await expect(row.locator("td").first()).toHaveText(formatDollars(cents));
  await expect(page.locator(".flow-table th", { hasText: /^Saved$/ })).toHaveCount(0);
};

for (const width of [1440, 390]) {
  test(`a loss reads From savings with no minus at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await openLive(page, "/spending?view=cashflow", {
      "GET /api/snapshot": (r) => r.fulfill({ json: lossSnapshot() }),
    });
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await check(page, views.soFar.saved.amountCents);
    await page.screenshot({ path: info.outputPath("so-far.png") });
    await page.getByRole("button", { name: "Projected", exact: true }).click();
    await check(page, views.projected.saved.amountCents);
    await page.screenshot({ path: info.outputPath("projected.png") });
  });
}
