import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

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

test("a palette recategorize keeps the older pages and the scroll position", async ({ page }) => {
  const snap = demoSnapshot();
  const restaurants = snap.categories.find((c) => c.name === "Restaurants");
  const isMarket = (t: { merchant: unknown }) => t.merchant === "Corner Market";
  const template = snap.transactions.find((t) => !isMarket(t));
  if (!template || !restaurants) throw new Error("fixture changed");
  const head = snap.transactions.slice(0, 40);
  const filler = Array.from({ length: 1500 - head.length }, (_, i) => {
    const day = new Date(Date.UTC(2020, 0, 1) - i * 86_400_000).toISOString().slice(0, 10);
    return { ...template, id: `filler-${i}`, date: day, merchant: `Filler ${i}` };
  });
  const all = [...head, ...filler];
  let patched = false;
  let served = 0;
  const rows = () =>
    all.map((t) => (patched && isMarket(t) ? { ...t, categoryId: restaurants.id } : t));
  await openLive(page, "/spending/transactions", {
    "GET /api/transactions": (r) => {
      const q = new URL(r.request().url()).searchParams;
      const offset = Number(q.get("offset") ?? 0);
      served += 1;
      return r.fulfill({ json: rows().slice(offset, offset + Number(q.get("limit") ?? 500)) });
    },
    "PATCH /api/transactions": async (r) => {
      patched = true;
      await respond(200, { changeId: "c-8", skipped: [] })(r);
    },
  });
  const rowsLoaded = () => page.locator("[data-tx-id]").count();
  const older = page.getByRole("button", { name: "Load older transactions" });
  for (let i = 0; i < 2; i += 1) {
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await older.click({ timeout: 500 });
    }).toPass();
    await expect.poll(() => served).toBe(i + 2);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
  await page.waitForTimeout(300);
  const before = await rowsLoaded();
  const requestsBefore = served;
  const y = await page.evaluate(() => window.scrollY);
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill("recategorize corner market to restaurants");
  await input.press("Enter");
  await expect(page.getByText("Moved Corner Market to Restaurants")).toBeVisible();
  await page.waitForTimeout(500);
  await expect.poll(() => served).toBe(requestsBefore + 1);
  expect(await rowsLoaded()).toBe(before);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThan(5);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator("[data-tx-id]", { hasText: "Corner Market" }).first()).toContainText(
    "Restaurants",
  );
});
