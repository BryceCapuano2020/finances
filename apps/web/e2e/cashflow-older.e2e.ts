import { cashFlowViews, DEMO_TODAY, demoSnapshot, formatDollars, windowed } from "@finances/core";
import { expect, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const YEAR = DEMO_TODAY.slice(0, 4);
const full = demoSnapshot();
const loaded = windowed(full, `${YEAR}-11-01`);
const { headline } = cashFlowViews(full, `${YEAR}-01-01`, `${YEAR}-12-31`, DEMO_TODAY).soFar;

const labelled = (label: string, cents: number) =>
  new RegExp(`${label}\\s*\\${formatDollars(cents)}`);

for (const width of [1440, 390]) {
  test(`a year older than the loaded rows shows the whole year at ${width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await openLive(page, `/spending?view=cashflow&p=year:${YEAR}-01-01`, {
      "GET /api/snapshot": (r) => r.fulfill({ json: loaded }),
    });
    const figures = page.getByRole("main");
    await expect(figures).toContainText(labelled("Income", headline.incomeCents));
    await expect(figures).toContainText(labelled("Spent", headline.spentCents));
    await page.screenshot({ path: info.outputPath("year.png") });
  });
}
