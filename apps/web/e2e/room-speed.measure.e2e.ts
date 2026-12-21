import { type Browser, expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });
test.skip(!process.env.MEASURE, "run with MEASURE=1 to time room changes");
test.describe.configure({ mode: "serial" });

const RUNS = Number(process.env.RUNS ?? 10);
const SETTLE_MS = 1500;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const points = (page: Page, action: string) =>
  page.evaluate(
    (a) => (window.__ingotMetrics ?? []).filter((p) => p.action === a).map((p) => p.durationMs),
    action,
  );

const coldThen = async (
  browser: Browser,
  from: string,
  act: (page: Page) => Promise<unknown>,
  action: string,
) => {
  const context = await browser.newContext({
    timezoneId: "UTC",
    viewport: { width: 1440, height: 900 },
    baseURL: test.info().project.use.baseURL,
  });
  const page = await context.newPage();
  await openDemo(page, from);
  await page.waitForTimeout(SETTLE_MS);
  const seen = (await points(page, action)).length;
  await act(page);
  await expect.poll(async () => (await points(page, action)).length).toBeGreaterThan(seen);
  const ms = (await points(page, action))[seen];
  await context.close();
  return ms;
};

const ROOMS: [string, string, string][] = [
  ["Review", "/spending", "/review"],
  ["Spending", "/review", "/spending"],
  ["Budget", "/spending", "/budget"],
  ["Wealth", "/spending", "/wealth"],
  ["Settings", "/spending", "/settings/categories"],
  ["Transactions", "/spending", "/spending/transactions"],
];

for (const [name, from, to] of ROOMS) {
  test(`cold room change into ${name}`, { tag: "@timing" }, async ({ browser }) => {
    const out: number[] = [];
    for (let i = 0; i < RUNS; i++)
      out.push(await coldThen(browser, from, (page) => goTo(page, to), "nav.route"));
    console.log(`ROOM ${name} median ${median(out)} runs ${JSON.stringify(out)}`);
  });
}

test("cold transaction panel open", { tag: "@timing" }, async ({ browser }) => {
  const out: number[] = [];
  for (let i = 0; i < RUNS; i++)
    out.push(
      await coldThen(
        browser,
        "/spending/transactions",
        (page) => page.locator("[data-tx-open]").first().click(),
        "transactions.open",
      ),
    );
  console.log(`ROOM Panel median ${median(out)} runs ${JSON.stringify(out)}`);
});
