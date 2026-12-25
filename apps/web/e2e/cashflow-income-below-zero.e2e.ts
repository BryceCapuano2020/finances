import { cashFlowViews, DEMO_TODAY, demoSnapshot, formatBalance } from "@finances/core";
import { expect, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const month = DEMO_TODAY.slice(0, 7);

const snapshot = (() => {
  const demo = demoSnapshot();
  const pay = demo.categories.find((c) => c.kind === "income");
  const charge = demo.transactions.find((t) => t.date.startsWith(month) && t.amountCents < 0);
  if (!pay || !charge) throw new Error("no rows to copy");
  const side = { ...pay, id: "side", name: "Sample Side" };
  const out = { ...charge, id: "money-out", amountCents: -3300, categoryId: side.id };
  return {
    ...demo,
    categories: [...demo.categories, side],
    transactions: [{ ...out, pending: false, merchant: "Sample Person" }, ...demo.transactions],
  };
})();

const { headline } = cashFlowViews(snapshot, `${month}-01`, `${month}-31`, DEMO_TODAY).soFar;

for (const width of [1440, 390]) {
  test(`income below zero shows its minus at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await openLive(page, "/spending?view=cashflow", {
      "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    });
    await expect(page.getByRole("main")).toContainText(
      new RegExp(`Income\\s*\\${formatBalance(headline.incomeCents)}`),
    );
    await page.screenshot({ path: info.outputPath("chart.png"), fullPage: true });
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const row = page.locator(".flow-table tr", { has: page.getByText("Sample Side") });
    await expect(row.locator("td").first()).toHaveText("-$33");
    await row.getByRole("button").click();
    const panel = page.locator(".flow-panel");
    await expect(panel.locator(".flow-trio .value").first()).toHaveText("-$33");
    await expect(panel.getByTestId("tx-count")).toHaveText("1");
    await expect(panel.getByText("Sample Person")).toBeVisible();
    await page.screenshot({ path: info.outputPath("panel.png"), fullPage: true });
  });
}

for (const width of [1440, 390]) {
  test(`a month with only money out still draws its rows at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const alone = {
      ...snapshot,
      schedule: [],
      recurring: [],
      transactions: snapshot.transactions.filter(
        (t) => t.id === "money-out" || !t.date.startsWith(month),
      ),
    };
    await openLive(page, "/spending?view=cashflow", {
      "GET /api/snapshot": (r) => r.fulfill({ json: alone }),
    });
    const chart = page.locator(".sankey-wrap");
    await expect(chart).toContainText("Sample Side");
    await expect(chart).toContainText("From savings");
    await expect(page.getByText("No cash flow")).toHaveCount(0);
    expect((await chart.boundingBox())?.height).toBeLessThan(1200);
    await page.screenshot({ path: info.outputPath("alone.png"), fullPage: true });
  });
}
