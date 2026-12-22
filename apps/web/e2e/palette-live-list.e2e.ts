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
  await expect(page.getByText("Moved Corner Market to Restaurants")).toBeVisible({
    timeout: 30000,
  });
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
  const state = {
    patched: false,
    served: 0,
    zero: 0,
    inflight: 0,
    top: false,
    pages: [] as string[][],
  };
  const isApi = (url: string) => new URL(url).pathname.startsWith("/api/");
  page.on("request", (r) => {
    if (isApi(r.url())) state.inflight += 1;
  });
  const done = (r: { url(): string }) => {
    if (isApi(r.url())) state.inflight -= 1;
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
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

const scrollToBottom = (page: Page) =>
  page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

// Scrolling is safe to repeat, a click is not: a click that Playwright reports as timed out may
// still have reached the app, and a second one asks for another page. So before each try, ask the
// app whether an earlier click already landed: the button reads "Loading", or the server has
// served one more page. The list renders in chunks as it is scrolled, so the scroll and the click
// stay in one retried step.
const clickOlder = async (page: Page, state: { served: number }) => {
  const older = page.getByRole("button", { name: "Load older transactions" });
  const loading = page.getByRole("button", { name: "Loading" });
  await expect(loading).toHaveCount(0, { timeout: 30000 });
  const served = state.served;
  let tried = false;
  await expect(async () => {
    if (tried && ((await loading.isVisible()) || state.served > served)) return;
    tried = true;
    await scrollToBottom(page);
    await older.click({ timeout: 3000 });
  }).toPass();
};

const loadOlder = async (page: Page, state: { served: number }, pages = 2) => {
  for (let i = 0; i < pages; i += 1) {
    await clickOlder(page, state);
    await expect.poll(() => state.served, { timeout: 30000 }).toBe(i + 1);
  }
};

// Resolves once the row count, scroll offset and page height have held still for 5 frames in a
// row, so a count or position read right after is not taken mid render.
const settled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        const read = () =>
          `${document.querySelectorAll("[data-tx-id]").length}|${window.scrollY}|${document.documentElement.scrollHeight}`;
        let last = read();
        let still = 0;
        const tick = () => {
          const now = read();
          still = now === last ? still + 1 : 0;
          last = now;
          if (still >= 5) done();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );

const recategorize = async (page: Page) => {
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill("recategorize corner market to restaurants");
  await input.press("Enter");
  // The toast follows the server's answer and the re-render of the whole list, which takes
  // seconds when the machine is busy. It also means the edit has reached the list.
  await expect(page.getByText("Moved Corner Market to Restaurants")).toBeVisible({
    timeout: 30000,
  });
};

const rowsLoaded = (page: Page) => page.locator("[data-tx-id]").count();
const rowIds = (page: Page) =>
  page.locator("[data-tx-id]").evaluateAll((els) => els.map((el) => el.getAttribute("data-tx-id")));
const expectNoDuplicates = async (page: Page) => {
  const ids = await rowIds(page);
  expect(new Set(ids).size).toBe(ids.length);
};
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

test("a palette recategorize keeps the older pages and the scroll position", async ({ page }) => {
  const state = await bigList(page, { route: "/spending/transactions", marketAt: 3 });
  await loadOlder(page, state);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
  await settled(page);
  const before = await rowsLoaded(page);
  const y = await scrollY(page);
  const requests = state.zero;
  await recategorize(page);
  // A late refetch would be an api request in flight, so wait for none before the quiet check.
  await expect.poll(() => state.inflight, { timeout: 30000 }).toBe(0);
  await settled(page);
  expect(state.zero).toBe(requests);
  await expect.poll(() => rowsLoaded(page), { timeout: 30000 }).toBeGreaterThanOrEqual(before);
  await expectNoDuplicates(page);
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
  await settled(page);
  const before = await rowsLoaded(page);
  const requests = state.zero;
  state.top = true;
  await recategorize(page);
  // A late refetch would be an api request in flight, so wait for none before the quiet check.
  await expect.poll(() => state.inflight, { timeout: 30000 }).toBe(0);
  await settled(page);
  expect(state.zero).toBe(requests);
  await expect.poll(() => rowsLoaded(page), { timeout: 30000 }).toBeGreaterThanOrEqual(before);
  await expectNoDuplicates(page);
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
    await scrollToBottom(page);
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
  await clickOlder(page, state);
  await expect.poll(() => state.pages.length, { timeout: 30000 }).toBeGreaterThanOrEqual(4);
  const index = (id: string | undefined) => Number(id?.replace("filler-", ""));
  const after = state.pages.slice(2);
  for (let k = 0; k + 1 < after.length; k += 1)
    expect(index(after[k + 1]?.[0])).toBe(index(after[k]?.at(-1)) + 1);
});
