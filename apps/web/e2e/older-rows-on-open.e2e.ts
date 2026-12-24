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
import { demoPlaidItems } from "../src/fixtures.ts";
import { categoryHref } from "../src/lib/hashRoute.ts";
import { openLive } from "./liveApi.ts";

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

const PLOT = "section.hero .spend-plot";

const paceLines = async (page: Page) => {
  await expect(page.locator(`${PLOT} path.spend-ref`)).toHaveCount(1);
  return page.locator(`${PLOT} svg path`).evaluateAll((all) => all.map((p) => p.getAttribute("d")));
};

const held = async (page: Page) => ({
  line: await page.locator(`${PLOT} path.spend-line`).getAttribute("d"),
  scale: await page.locator(`${PLOT} .spend-ytick`).allTextContents(),
  plot: await page.locator(PLOT).boundingBox(),
});

const labelTop = async (page: Page, name: string) =>
  (await page.locator(`${PLOT} .spend-end`, { hasText: name }).boundingBox())?.y;

const overlaps = (page: Page, within: string) =>
  page.locator(within).evaluate((root) => {
    const boxes = [...root.querySelectorAll<HTMLElement>("*")]
      .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
      .filter((e) => getComputedStyle(e).visibility !== "hidden" && e.getClientRects().length)
      .map((e) => ({ text: e.textContent, r: e.getBoundingClientRect() }));
    return boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter(
          (b) =>
            a.r.left < b.r.right - 1 &&
            b.r.left < a.r.right - 1 &&
            a.r.top < b.r.bottom - 1 &&
            b.r.top < a.r.bottom - 1,
        )
        .map((b) => `${a.text} / ${b.text}`),
    );
  });

const PHONES = [390, 375];
const PHONE_DATES = 4;
const WIDE_DATES = 5;

const onPhones = async (page: Page, within: string, name: string) => {
  const dates = page.locator(`${within} .spend-xtick`);
  for (const width of PHONES) {
    await page.setViewportSize({ width, height: 844 });
    await expect(dates).toHaveCount(PHONE_DATES);
    expect(await overlaps(page, within)).toEqual([]);
    await page.screenshot({ path: shot(`${name}-${width}`) });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(dates).toHaveCount(WIDE_DATES);
};

const lean: Snapshot = {
  ...full,
  transactions: full.transactions.filter(
    (t) => monthOf(t.date) !== early || t.amountCents > 0 || t.date <= `${early}-02`,
  ),
};
const leanLoaded = windowed(lean, `${addMonths(MONTH, -3)}-01`);
const EARLY_VIEW = `/spending?p=month:${early}-01`;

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

test("an early loaded month draws what was spent at once and holds the scale", async ({
  page,
  browser,
}) => {
  const whole = await browser.newPage({ timezoneId: "UTC", reducedMotion: "reduce" });
  await open(whole, EARLY_VIEW, lean);
  const wanted = await paceLines(whole);
  await whole.close();
  const wait = gate();
  await open(page, EARLY_VIEW, leanLoaded, async (r) => {
    await wait.held;
    await r.fulfill({ json: lean });
  });
  await expect(page.locator(`${PLOT} path.spend-line`)).toBeVisible();
  await expect(page.locator("section.hero .skeleton")).toHaveCount(0);
  await expect(page.locator(`${PLOT} path.spend-ref`)).toHaveCount(0);
  await expect(page.locator(PLOT)).not.toContainText("Avg month");
  const before = await held(page);
  const spentTop = await labelTop(page, "Spent");
  await page.screenshot({ path: shot("usual-loading") });
  await onPhones(page, "section.hero .spend-chart", "usual-loading");
  wait.release();
  await expect.poll(() => paceLines(page)).toEqual(wanted);
  expect(await held(page)).toEqual(before);
  expect(await labelTop(page, "Spent")).toBe(spentTop);
  await expect(page.locator(PLOT)).toContainText("Avg month");
  await page.screenshot({ path: shot("usual-loaded") });
  await onPhones(page, "section.hero .spend-chart", "usual-loaded");
});

test("the difference chart shows no number until the usual line is there", async ({ page }) => {
  const wait = gate();
  await open(
    page,
    EARLY_VIEW,
    { ...loaded, preferences: { ...loaded.preferences, spendingChart: "difference" } },
    async (r) => {
      await wait.held;
      await r.fulfill({ json: full });
    },
  );
  await expect(page.locator("section.hero .skeleton")).toBeVisible();
  await expect(page.locator("section.hero .hero-number")).toHaveText(/^\s*$/);
  wait.release();
  await expect(page.locator("section.hero .hero-number")).toContainText("$");
});

test("a failed older read says so inside the chart and moves nothing", async ({ page }) => {
  const wait = gate();
  await open(page, EARLY_VIEW, loaded, async (r) => {
    await wait.held;
    await r.fulfill({ status: 500, json: {} });
  });
  await expect(page.locator(`${PLOT} path.spend-line`)).toBeVisible();
  const before = await held(page);
  wait.release();
  await expect(page.locator(PLOT).getByRole("alert")).toHaveText("Could not load the average");
  expect(await held(page)).toEqual(before);
  await expect(page.locator("section.hero .hero-number")).toBeVisible();
  await expect(page.locator("section.breakdown")).toBeVisible();
  await page.screenshot({ path: shot("usual-failed") });
  await onPhones(page, "section.hero .spend-chart", "usual-failed");
});

const average = (page: Page) =>
  page.locator(`${PLOT} .spend-end`, { hasText: "Avg month" }).locator("b").innerText();

const charge = full.transactions.find(
  (t) => t.categoryId === groceries && t.amountCents < 0 && !t.splits && !t.pending,
);
if (!charge) throw new Error("demo has no plain groceries charge");
const synced: Snapshot = {
  ...full,
  transactions: [
    ...Array.from({ length: 7 }, (_, back) => ({
      ...charge,
      id: `plaid:synced-${back}`,
      date: `${addMonths(early, -back)}-10`,
      amountCents: -100_000,
    })),
    ...full.transactions,
  ],
};

test("a refresh drops the older average until it is read with the new rows", async ({
  page,
  browser,
}) => {
  const whole = await browser.newPage({ timezoneId: "UTC", reducedMotion: "reduce" });
  await open(whole, EARLY_VIEW, synced);
  const wanted = await average(whole);
  await whole.close();
  const sync = gate();
  const reread = gate();
  let brought = false;
  await open(page, "/spending", loaded, undefined, {
    "GET /api/snapshot": async (r) => {
      const older = new URL(r.request().url()).searchParams.get("from") === longerStart(DEMO_TODAY);
      if (!older)
        return r.fulfill({
          json: brought ? windowed(synced, `${addMonths(MONTH, -3)}-01`) : loaded,
        });
      if (!brought) return r.fulfill({ json: full });
      await reread.held;
      await r.fulfill({ json: synced });
    },
    "GET /api/plaid/items": (r) => r.fulfill({ json: { items: demoPlaidItems() } }),
    "POST /api/plaid/sync": async (r) => {
      await sync.held;
      await r.fulfill({ json: { status: "done", ok: true, error: null, runs: [] } });
    },
  });
  const refresh = page.getByRole("button", { name: "Refresh", exact: true }).first();
  await refresh.click();
  await expect(refresh).toHaveAttribute("aria-busy", "true");
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, `#${EARLY_VIEW}`);
  await expect(page.locator(`${PLOT} path.spend-ref`)).toHaveCount(1);
  const before = await average(page);
  expect(before).not.toBe(wanted);
  const spent = page.locator("section.hero .hero-number");
  const spentBefore = await spent.innerText();
  brought = true;
  sync.release();
  await expect(spent).not.toHaveText(spentBefore);
  await expect(page.locator(`${PLOT} path.spend-ref`)).toHaveCount(0);
  await expect(page.locator(PLOT)).not.toContainText("Avg month");
  reread.release();
  await expect.poll(() => average(page)).toBe(wanted);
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
  const loading = (await section.boundingBox())?.height ?? 0;
  for (const width of PHONES) {
    await page.setViewportSize({ width, height: 844 });
    await section.scrollIntoViewIfNeeded();
    expect(await overlaps(page, ".obj")).toEqual([]);
    await page.screenshot({ path: shot(`merchants-loading-${width}`) });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  wait.release();
  const rows = section.locator("[data-merchant-link]");
  await expect(rows).toHaveCount(wanted.length);
  for (const [i, m] of wanted.entries())
    await expect(rows.nth(i)).toContainText(formatDollars(m.cents));
  expect(Math.abs(((await section.boundingBox())?.height ?? 0) - loading)).toBeLessThan(24);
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
  const panel = page.locator(".flow-panel");
  await panel.screenshot({ path: shot("cashflow-loading") });
  const loading = (await panel.boundingBox())?.height ?? 0;
  for (const width of PHONES) {
    await page.setViewportSize({ width, height: 844 });
    expect(await overlaps(page, ".flow-panel")).toEqual([]);
    await panel.screenshot({ path: shot(`cashflow-loading-${width}`) });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  save.release();
  await expect.poll(() => reads.longer).toBe(2);
  await expect(count).toHaveText(String(rowsOfYear.length));
  expect(Math.abs(((await panel.boundingBox())?.height ?? 0) - loading)).toBeLessThan(32);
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
