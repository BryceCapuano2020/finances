import { expect, type Page, type Route, test } from "@playwright/test";
import { DEMO_TODAY } from "../src/fixtures.ts";
import {
  arrival,
  base,
  button,
  holdNext,
  json,
  many,
  openBank,
  palette,
  resting,
  row,
  rowOf,
  running,
} from "./refreshBank.ts";

type Row = (typeof base.transactions)[number];

const newestFirst = (rows: Row[]) =>
  rows.toSorted((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

const olderThan = (rows: Row[], last: Row) =>
  newestFirst(rows)
    .filter((t) => t.date < last.date || (t.date === last.date && t.id < last.id))
    .slice(0, 500);

const loadOlder = (page: Page) => page.getByRole("button", { name: /Load older/ });

const toBottom = (page: Page) =>
  expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(loadOlder(page)).toBeInViewport({ timeout: 100 });
  }).toPass();

const lastShows = (page: Page, id: string) =>
  expect
    .poll(async () => {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      return rowOf(page, id).count();
    })
    .toBe(1);

const holdMove = async (page: Page) => {
  let held: Route | null = null;
  await page.route(
    (url) => url.pathname === "/api/transactions",
    (r) => {
      if (r.request().method() !== "PATCH") return r.fallback();
      held = r;
    },
  );
  return {
    waiting: () => expect.poll(() => held !== null).toBe(true),
    answer: (body: unknown) => json(held as unknown as Route, body),
  };
};

const failReads = (page: Page) =>
  page.route(
    (url) => url.pathname === "/api/snapshot",
    (r) => json(r, { error: "boom" }, 500),
  );

const tooSoon = (page: Page) => page.waitForTimeout(700);

const market = base.transactions.find(
  (t) => t.merchant === "Corner Market" && !t.splits && t.id !== "t-market-split",
);
const restaurants = base.categories.find((c) => c.name === "Restaurants");

test("an older page loaded during the read is not thrown away", async ({ page }) => {
  const rows = many(600);
  const all = [...rows, ...base.transactions];
  const bank = await openBank(page, {
    route: "/spending/transactions",
    rows,
    brings: (same) =>
      same.map((t) => (t.id === rows.at(-1)?.id ? { ...t, merchant: "Renamed Grocer" } : t)),
  });
  await toBottom(page);
  await button(page).click();
  const reread = await holdNext(page, (url) => url.pathname === "/api/transactions");
  await bank.release();
  await reread.waiting();
  const first = newestFirst(all).slice(0, 500);
  const oldest = olderThan(all, first.at(-1) as Row).at(-1) as Row;
  await loadOlder(page).click();
  await lastShows(page, oldest.id);
  await reread.answer(first);
  await expect(rowOf(page, rows.at(-1)?.id ?? "")).toContainText("Renamed Grocer");
  await lastShows(page, oldest.id);
});

test("an older page that answers after the read leaves no gap", async ({ page }) => {
  const rows = many(1200);
  const fresh = [0, 1, 2].map((i) => row(`plaid:new-${i}`, "Corner Grocer", { date: DEMO_TODAY }));
  const bank = await openBank(page, {
    route: "/spending/transactions",
    rows,
    brings: (same) => [...fresh, ...same],
  });
  await toBottom(page);
  await button(page).click();
  const older = await holdNext(
    page,
    (url) => url.pathname === "/api/transactions" && url.searchParams.has("before"),
  );
  const last = newestFirst(bank.rows).slice(0, 500).at(-1) as Row;
  await loadOlder(page).click();
  await older.waiting();
  await bank.release();
  await expect(rowOf(page, "plaid:new-0")).toBeAttached();
  await older.answer(olderThan(bank.rows, last));
  const edge = newestFirst(bank.rows)[499] as Row;
  await expect
    .poll(async () => {
      await page.mouse.wheel(0, 2000);
      return rowOf(page, edge.id).count();
    })
    .toBe(1);
});

test("a new search made during the read is kept", async ({ page }) => {
  const kept = row("plaid:kept", "Kept Grocer", { date: "2026-12-09" });
  const other = row("plaid:other", "Other Grocer", { date: "2026-12-09" });
  const bank = await openBank(page, {
    route: "/spending/transactions?q=Kept",
    rows: [kept, other],
  });
  await expect(rowOf(page, kept.id)).toBeVisible();
  await button(page).click();
  const reread = await holdNext(page, (url) => url.pathname === "/api/transactions");
  await bank.release();
  await reread.waiting();
  await page.evaluate(() => {
    window.location.hash = "/spending/transactions?q=Other";
  });
  await expect(rowOf(page, other.id)).toBeVisible();
  await reread.answer([kept]);
  await expect(rowOf(page, other.id)).toBeVisible();
  await expect(rowOf(page, kept.id)).toHaveCount(0);
});

test("a move still saving is not undone by the new rows", async ({ page }) => {
  const bank = await openBank(page, { route: "/spending/transactions" });
  const move = await holdMove(page);
  const moved = rowOf(page, market?.id ?? "").filter({ hasText: "Restaurants" });
  await button(page).click();
  await palette(page, "recategorize corner market to restaurants");
  await move.waiting();
  await expect(moved).toHaveCount(1);
  await bank.release();
  await resting(page);
  await tooSoon(page);
  await expect(moved).toHaveCount(1);
  bank.rows = bank.rows.map((t) =>
    t.merchant === "Corner Market" ? { ...t, categoryId: restaurants?.id ?? null } : t,
  );
  await move.answer({ changeId: "c-1" });
  await expect(rowOf(page, arrival.id)).toBeAttached();
  await expect(moved).toHaveCount(1);
});

test("a merge in its Undo window is not reverted by the new rows", async ({ page }) => {
  const bank = await openBank(page, { route: "/settings/categories" });
  let posted = 0;
  await page.route("**/api/categories/*/merge", (r) => {
    posted += 1;
    return json(r, {});
  });
  const merged = page.locator("main").getByText("Restaurants", { exact: true });
  await expect(merged.first()).toBeVisible();
  await button(page).click();
  await palette(page, "merge restaurants into groceries");
  await expect(merged).toHaveCount(0);
  await bank.release();
  await resting(page);
  await tooSoon(page);
  await expect(merged).toHaveCount(0);
  expect(posted).toBe(0);
  await page.clock.fastForward(30_000);
  await expect.poll(() => posted).toBe(1);
  await expect(merged).toHaveCount(0);
});

test("a failed read after a sync shows the reason", async ({ page }) => {
  const bank = await openBank(page);
  await button(page).click();
  await running(page);
  await failReads(page);
  await bank.release();
  await expect(page.getByRole("status")).toContainText("boom");
});

test("a failed read after a followed sync does not follow it again", async ({ page }) => {
  const bank = await openBank(page, { syncing: true });
  await running(page);
  await failReads(page);
  bank.syncing = false;
  await expect
    .poll(async () => {
      await page.clock.fastForward(5_000);
      return button(page).getAttribute("aria-busy");
    })
    .toBeNull();
  await resting(page);
  await page.evaluate(() => {
    window.location.hash = "/settings/connections";
  });
  await expect(page.locator("main h1")).toHaveText("Connections");
  await resting(page);
});

const holdFrames = (page: Page) =>
  page.evaluate(() => {
    const real = window.requestAnimationFrame.bind(window);
    const held: FrameRequestCallback[] = [];
    window.requestAnimationFrame = (frame) => held.push(frame);
    Object.assign(window, {
      heldFrames: () => held.length,
      releaseFrames: () => {
        window.requestAnimationFrame = real;
        for (const frame of held.splice(0)) real(frame);
      },
    });
  });

test("a row marked in the frame before the new rows land stays marked", async ({ page }) => {
  const mine = row("plaid:mine", "Corner Grocer", { date: DEMO_TODAY, reviewed: false });
  const bank = await openBank(page, { route: "/spending/transactions", rows: [mine] });
  const mark = rowOf(page, mine.id).locator(".check-btn");
  await expect(mark).toHaveAttribute("aria-pressed", "false");
  await button(page).click();
  const reread = await holdNext(page, (url) => url.pathname === "/api/transactions");
  await bank.release();
  await reread.waiting();
  const stale = newestFirst(bank.rows).slice(0, 500);
  await holdFrames(page);
  await reread.answer(stale);
  await page.waitForFunction("window.heldFrames() > 0");
  await mark.dispatchEvent("click");
  await page.evaluate("window.releaseFrames()");
  await expect.poll(() => bank.patches.length).toBe(1);
  await expect(rowOf(page, arrival.id)).toBeAttached();
  await expect(mark).toHaveAttribute("aria-pressed", "true");
});
