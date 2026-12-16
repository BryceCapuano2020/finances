import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const SLOW_MS = 40;

const makeClicksSlow = (page: Page) =>
  page.evaluate((ms) => {
    document.addEventListener(
      "click",
      () => {
        const until = performance.now() + ms;
        while (performance.now() < until);
      },
      true,
    );
  }, SLOW_MS);

const recorded = async (page: Page) =>
  (await page.evaluate(() => window.__ingotMetrics ?? [])).flatMap((p) =>
    p.kind === "action" ? [p] : [],
  );

const CLICKED = ["search.open", "transactions.open"];

test("named actions record well-formed points", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await makeClicksSlow(page);

  await page.locator("[data-tx-open]").first().click();
  await page.getByRole("button", { name: "Search" }).first().click();

  await expect
    .poll(async () => (await recorded(page)).map((p) => p.action).sort())
    .toEqual(expect.arrayContaining(CLICKED));

  const clicked = (await recorded(page)).filter((p) => CLICKED.includes(p.action));
  expect(clicked.length).toBeGreaterThanOrEqual(CLICKED.length);
  for (const point of clicked) {
    expect(point.kind).toBe("action");
    for (const key of [
      "durationMs",
      "inputDelayMs",
      "processingMs",
      "presentationMs",
      "requests",
      "serverMs",
      "settledMs",
    ] as const) {
      expect(Number.isFinite(point[key])).toBe(true);
      expect(point[key]).toBeGreaterThanOrEqual(0);
    }
    expect(point.durationMs).toBeGreaterThanOrEqual(SLOW_MS - 8);
    expect(point.settledMs).toBeGreaterThanOrEqual(point.durationMs);
  }
});

test("a route change records nav.route", async ({ page }) => {
  await openDemo(page, "/spending");
  await page.evaluate(() => {
    window.location.hash = "/budget";
  });
  await expect.poll(async () => (await recorded(page)).map((p) => p.action)).toContain("nav.route");
});
