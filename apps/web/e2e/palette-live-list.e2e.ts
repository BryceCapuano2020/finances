import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

test.setTimeout(90_000);

test("a palette recategorize updates the live Transactions list at once", async ({ page }) => {
  const snap = demoSnapshot();
  const restaurants = snap.categories.find((c) => c.name === "Restaurants");
  const moved = new Set(
    snap.transactions.filter((t) => t.merchant === "Corner Market").map((t) => t.id),
  );
  let released = false;
  let patched = false;
  const rows = () =>
    snap.transactions.map((t) =>
      patched && moved.has(t.id) ? { ...t, categoryId: restaurants?.id } : t,
    );
  await openLive(page, "/spending/transactions", {
    "GET /api/transactions": (r) => r.fulfill({ json: rows() }),
    "PATCH /api/transactions": async (r) => {
      await expect.poll(() => released).toBe(true);
      patched = true;
      await respond(200, { changeId: "c-9", skipped: [] })(r);
    },
  });
  const market = page.locator("[data-tx-id]", { hasText: "Corner Market" });
  await expect(market.first()).toBeVisible();
  await expect(market.first()).not.toContainText("Restaurants");
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill("recategorize corner market to restaurants");
  await input.press("Enter");
  await expect(market.first()).toContainText("Restaurants");
  released = true;
  await expect(page.getByText("Moved Corner Market to Restaurants")).toBeVisible();
  await expect(market.first()).toContainText("Restaurants");
});

const bigList = async (
  page: Page,
  options: { route: string; marketAt: number; sameCategory?: boolean; total?: number },
) => {
  const snap = demoSnapshot();
  const restaurants = snap.categories.find((c) => c.name === "Restaurants");
  const isMarket = (t: { merchant: unknown }) => t.merchant === "Corner Market";
  const market = snap.transactions.filter(isMarket);
  const template = snap.transactions.find((t) => !isMarket(t));
  if (!template || !restaurants || !market[0]) throw new Error("fixture changed");
  const kind = options.sameCategory ? market[0].categoryId : template.categoryId;
  const filler = Array.from({ length: (options.total ?? 1500) - market.length }, (_, i) => {
    const day = new Date(Date.UTC(2020, 0, 1) - i * 86_400_000).toISOString().slice(0, 10);
    return { ...template, id: `filler-${i}`, date: day, merchant: `Filler ${i}`, categoryId: kind };
  });
  const marketDate = filler[options.marketAt]?.date ?? "2020-01-01";
  const moved = market.map((t) => ({
    ...t,
    date: marketDate,
    ...(options.sameCategory ? { categoryId: kind } : {}),
  }));
  const all = [...filler, ...moved].sort((a, b) =>
    a.date === b.date ? (a.id < b.id ? 1 : -1) : a.date < b.date ? 1 : -1,
  );
  const state = { patched: false, served: 0, zero: 0, top: false, pages: [] as string[][] };
  const rows = () => {
    const base = all.map((t) =>
      state.patched && isMarket(t) ? { ...t, categoryId: restaurants.id } : t,
    );
    const fresh = { ...template, id: "fresh-top", date: "2020-02-01", merchant: "Fresh arrival" };
    return state.top ? [fresh, ...base] : base;
  };
  await openLive(page, options.route.replace("{cat}", market[0].categoryId ?? ""), {
    "GET /api/transactions": (r) => {
      const q = new URL(r.request().url()).searchParams;
      const offset = Number(q.get("offset") ?? 0);
      const cats = q.getAll("categoryId");
      if (!q.has("before")) state.zero += 1;
      else state.served += 1;
      const [cursorDate = "", cursorId = ""] = (q.get("before") ?? "").split("|");
      const list = rows()
        .filter((t) => !cats.length || cats.includes(t.categoryId ?? ""))
        .filter(
          (t) =>
            !q.has("before") || t.date < cursorDate || (t.date === cursorDate && t.id < cursorId),
        );
      const out = list.slice(offset, offset + Number(q.get("limit") ?? 500));
      state.pages.push(out.map((t) => t.id));
      return r.fulfill({ json: out });
    },
    "PATCH /api/transactions": async (r) => {
      state.patched = true;
      await respond(200, { changeId: "c-8", skipped: [] })(r);
    },
  });
  return state;
};

const loadOlder = async (page: Page, state: { served: number }, pages = 2) => {
  const older = page.getByRole("button", { name: "Load older transactions" });
  for (let i = 0; i < pages; i += 1) {
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await older.click({ timeout: 3000 });
    }).toPass();
    await expect.poll(() => state.served, { timeout: 30000 }).toBe(i + 1);
  }
};

const recategorize = async (page: Page) => {
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill("recategorize corner market to restaurants");
  await input.press("Enter");
  await expect(page.getByText("Moved Corner Market to Restaurants")).toBeVisible();
};

const rowsLoaded = (page: Page) => page.locator("[data-tx-id]").count();
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

test("a palette recategorize keeps the older pages and the scroll position", async ({ page }) => {
  const state = await bigList(page, { route: "/spending/transactions", marketAt: 3 });
  await loadOlder(page, state);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
  await page.waitForTimeout(300);
  const before = await rowsLoaded(page);
  const y = await scrollY(page);
  const requests = state.zero;
  await recategorize(page);
  await page.waitForTimeout(500);
  expect(state.zero).toBe(requests);
  expect(await rowsLoaded(page)).toBe(before);
  expect(Math.abs((await scrollY(page)) - y)).toBeLessThan(5);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator("[data-tx-id]", { hasText: "Corner Market" }).first()).toContainText(
    "Restaurants",
  );
});

test("a new arrival at the top does not cost the list an older row", async ({ page }) => {
  const state = await bigList(page, { route: "/spending/transactions", marketAt: 3 });
  await loadOlder(page, state);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
  await page.waitForTimeout(300);
  const before = await rowsLoaded(page);
  const requests = state.zero;
  state.top = true;
  await recategorize(page);
  await page.waitForTimeout(500);
  expect(state.zero).toBe(requests);
  expect(await rowsLoaded(page)).toBe(before);
});

test("rows past the first page that leave the filter disappear", async ({ page }) => {
  const state = await bigList(page, {
    route: "/spending/transactions?cat={cat}",
    marketAt: 520,
    sameCategory: true,
  });
  await loadOlder(page, state, 1);
  const market = page.locator("[data-tx-id]", { hasText: "Corner Market" });
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    expect(await market.count()).toBeGreaterThan(0);
  }).toPass({ timeout: 40000 });
  await recategorize(page);
  await expect(market).toHaveCount(0);
});

test("loading older rows after rows left the filter skips nothing", async ({ page }) => {
  const state = await bigList(page, {
    route: "/spending/transactions?cat={cat}",
    marketAt: 700,
    sameCategory: true,
    total: 2000,
  });
  await loadOlder(page, state);
  await recategorize(page);
  await page.waitForTimeout(300);
  const older = page.getByRole("button", { name: "Load older transactions" });
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await older.click({ timeout: 3000 });
  }).toPass();
  await expect.poll(() => state.pages.length, { timeout: 30000 }).toBeGreaterThanOrEqual(4);
  const index = (id: string | undefined) => Number(id?.replace("filler-", ""));
  const after = state.pages.slice(2);
  for (let k = 0; k + 1 < after.length; k += 1)
    expect(index(after[k + 1]?.[0])).toBe(index(after[k]?.at(-1)) + 1);
});
