import {
  addMonths,
  cashFlowViews,
  categoryActivity,
  categoryTopMerchants,
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  longerStart,
  monthOf,
  type Snapshot,
  windowed,
} from "@finances/core";
import { expect, type Page, type Route, test } from "@playwright/test";
import { categoryHref } from "../src/lib/hashRoute.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });

const MONTH = monthOf(DEMO_TODAY);
const YEAR = DEMO_TODAY.slice(0, 4);
const full = demoSnapshot();
const loaded = windowed(full, `${addMonths(MONTH, -3)}-01`);
const early = addMonths(MONTH, -2);
const groceries = full.categories.find((c) => c.name === "Groceries")?.id ?? "";
const shot = (name: string) => `test-results/shots/older-rows/${name}.png`;

interface Reads {
  longer: number;
}

type Answer = (route: Route) => Promise<void> | void;

const open = async (
  page: Page,
  path: string,
  app: Snapshot = loaded,
  longer: Answer = (r) => r.fulfill({ json: full }),
  extra: Record<string, Answer> = {},
): Promise<Reads> => {
  const reads = { longer: 0 };
  await openLive(page, path, {
    "GET /api/snapshot": (r) => {
      const from = new URL(r.request().url()).searchParams.get("from");
      if (from !== longerStart(DEMO_TODAY)) return r.fulfill({ json: app });
      reads.longer += 1;
      return longer(r);
    },
    "GET /api/transactions": (r) => {
      const asked = new URL(r.request().url()).searchParams;
      const from = asked.get("from") ?? "";
      const to = asked.get("to") ?? "9999";
      return r.fulfill({ json: full.transactions.filter((t) => t.date >= from && t.date <= to) });
    },
    ...extra,
  });
  return reads;
};

const paceLines = async (page: Page) => {
  await expect(page.locator("section.hero .spend-plot svg path").first()).toBeVisible();
  await expect(page.locator("section.hero .skeleton")).toHaveCount(0);
  return page
    .locator("section.hero .spend-plot svg path")
    .evaluateAll((all) => all.map((p) => p.getAttribute("d")));
};

const gate = () => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { held, release };
};

test("the current month asks for no older rows", async ({ page }) => {
  const reads = await open(page, "/spending", windowed(full, `${addMonths(MONTH, -6)}-01`));
  await paceLines(page);
  await page.goto("/#/budget");
  await expect(page.locator("a.plan-link").first()).toBeVisible();
  expect(reads.longer).toBe(0);
});

test("an early loaded month draws the usual line of the full history", async ({
  page,
  browser,
}) => {
  const whole = await browser.newPage({ timezoneId: "UTC", reducedMotion: "reduce" });
  await open(whole, `/spending?p=month:${early}-01`, full);
  const wanted = await paceLines(whole);
  await whole.close();
  const wait = gate();
  await open(page, `/spending?p=month:${early}-01`, loaded, async (r) => {
    await wait.held;
    await r.fulfill({ json: full });
  });
  await expect(page.locator("section.hero .skeleton")).toBeVisible();
  await expect(page.locator("section.hero .spend-plot svg path")).toHaveCount(0);
  await page.screenshot({ path: shot("usual-loading") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: shot("usual-loading-390") });
  await page.setViewportSize({ width: 1280, height: 800 });
  wait.release();
  await expect.poll(() => paceLines(page)).toEqual(wanted);
  await page.screenshot({ path: shot("usual-loaded") });
});

test("a failed older read says so and keeps the rest of the page", async ({ page }) => {
  await open(page, `/spending?p=month:${early}-01`, loaded, respond(500));
  await expect(page.getByRole("alert")).toHaveText("Could not load the usual line");
  await expect(page.locator("section.hero .hero-number")).toBeVisible();
  await expect(page.locator("section.breakdown")).toBeVisible();
  await page.screenshot({ path: shot("usual-failed") });
});

test("a past month's top merchants of 12 months count the older rows", async ({ page }) => {
  const wanted = categoryTopMerchants(full, groceries, early).year;
  const wait = gate();
  await open(page, `${categoryHref(groceries).slice(1)}?month=${early}`, loaded, async (r) => {
    await wait.held;
    await r.fulfill({ json: full });
  });
  const section = page.getByRole("region", { name: "Top merchants 12 months" });
  await expect(section.locator(".skeleton")).toBeVisible();
  await expect(section.locator("[data-merchant-link]")).toHaveCount(0);
  await page.screenshot({ path: shot("merchants-loading") });
  wait.release();
  const rows = section.locator("[data-merchant-link]");
  await expect(rows).toHaveCount(wanted.length);
  for (const [i, m] of wanted.entries())
    await expect(rows.nth(i)).toContainText(formatDollars(m.cents));
});

const openGroceries = async (page: Page) => {
  const node = cashFlowViews(full, `${YEAR}-01-01`, `${YEAR}-12-31`, DEMO_TODAY).soFar.nodes.find(
    (n) => n.categoryId === groceries,
  );
  await page.getByRole("button", { name: "Categories", exact: true }).click();
  await page.locator(`[data-flow-id="${node?.id}"]`).click();
};

const rowsOfYear = categoryActivity(full, groceries, `${YEAR}-01-01`, `${YEAR}-12-31`);
const YEAR_VIEW = `/spending?view=cashflow&p=year:${YEAR}-01-01`;

test("the Cash flow list of a year has its older rows and reads them again after an edit", async ({
  page,
}) => {
  const save = gate();
  const patches = Object.fromEntries(
    rowsOfYear.map((t) => [
      `PATCH /api/transactions/${t.id}`,
      async (r: Route) => {
        await save.held;
        await r.fulfill({ json: {} });
      },
    ]),
  );
  const reads = await open(page, YEAR_VIEW, loaded, undefined, patches);
  await expect(page.getByRole("button", { name: "Categories", exact: true })).toBeVisible();
  expect(reads.longer).toBe(0);
  await openGroceries(page);
  const count = page.getByTestId("tx-count");
  await expect(count).toHaveText(String(rowsOfYear.length));
  expect(reads.longer).toBe(1);
  await page.screenshot({ path: shot("cashflow-list") });

  await page.locator("[data-tx-open]").first().click();
  const notes = page.locator(".drawer textarea").first();
  await notes.fill("checked");
  await notes.blur();
  await expect(count).toHaveCount(0);
  expect(reads.longer).toBe(1);
  await page.keyboard.press("Escape");
  await page.locator(".flow-panel").screenshot({ path: shot("cashflow-loading") });
  save.release();
  await expect.poll(() => reads.longer).toBe(2);
  await expect(count).toHaveText(String(rowsOfYear.length));
});

test("an older row of the Cash flow list opens on the Transactions screen", async ({ page }) => {
  await open(page, YEAR_VIEW);
  await openGroceries(page);
  await expect(page.getByTestId("tx-count")).toHaveText(String(rowsOfYear.length));
  await page.getByRole("button", { name: "Oldest", exact: true }).click();
  await page.locator("[data-tx-open]").first().click();
  await expect(page).toHaveURL(/spending\/transactions\?tx=.*&from=/);
  await expect(page.locator(".drawer")).toBeVisible();
});
