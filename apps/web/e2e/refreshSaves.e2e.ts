import { expect, type Page, type Route, test } from "@playwright/test";
import { base, button, json, openBank, palette, resting, running } from "./refreshBank.ts";

const openCategories = async (page: Page) => {
  const bank = await openBank(page, { route: "/settings/categories" });
  const server = { categories: base.categories, reads: 0, saves: 0 };
  let held: Route | null = null;
  let stale: Route | null = null;
  let holdRead = false;
  const snapshot = () => ({ ...base, categories: server.categories, transactions: bank.rows });
  await page.route("**/api/snapshot*", (r) => {
    server.reads += 1;
    if (!holdRead) return json(r, snapshot());
    holdRead = false;
    stale = r;
  });
  await page.route("**/api/categories/*", (r) => {
    server.saves += 1;
    held = r;
  });
  const row = page.locator("tr", { hasText: "Groceries" });
  await expect(row).toBeVisible();
  return {
    bank,
    server,
    hidden: row.getByText("Hidden", { exact: true }),
    hide: async () => {
      await palette(page, "hide groceries");
      await expect.poll(() => server.saves).toBe(1);
    },
    holdNextRead: () => {
      holdRead = true;
    },
    // The refresh reads after its button rests, and a save made before that makes it wait.
    oldReadHeld: () => expect.poll(() => stale !== null).toBe(true),
    answerOldRead: async () => {
      const answered = page.waitForResponse((r) => r.url().includes("/api/snapshot"));
      await json(stale as unknown as Route, { ...base, transactions: bank.rows });
      await answered;
    },
    save: async () => {
      server.categories = base.categories.map((c) =>
        c.name === "Groceries" ? { ...c, disabled: true } : c,
      );
      await json(held as unknown as Route, {});
    },
    refuse: () => json(held as unknown as Route, { error: "Save refused" }, 500),
  };
};

test("a category hidden with a slow save stays hidden through a refresh", async ({ page }) => {
  const app = await openCategories(page);
  await app.hide();
  await expect(app.hidden).toBeVisible();
  const before = app.server.reads;
  await button(page).click();
  await running(page);
  await app.bank.release();
  await resting(page);
  await page.clock.runFor(10_000);
  await expect(app.hidden).toBeVisible();
  expect(app.server.reads).toBe(before);
  await app.save();
  await expect.poll(() => app.server.reads).toBe(before + 1);
  await expect(app.hidden).toBeVisible();
});

test("a save made while the refresh is reading stays on screen", async ({ page }) => {
  const app = await openCategories(page);
  app.holdNextRead();
  await button(page).click();
  await app.bank.release();
  await app.oldReadHeld();
  await app.hide();
  await app.answerOldRead();
  await expect(app.hidden).toBeVisible();
  const before = app.server.reads;
  await app.save();
  await expect.poll(() => app.server.reads).toBe(before + 1);
  await expect(app.hidden).toBeVisible();
});

test("a save refused during a refresh goes back and the refresh still finishes", async ({
  page,
}) => {
  const app = await openCategories(page);
  await button(page).click();
  await running(page);
  await app.hide();
  await app.bank.release();
  await resting(page);
  await expect(app.hidden).toBeVisible();
  const before = app.server.reads;
  await app.refuse();
  await expect(page.getByText("Save refused")).toBeVisible();
  await expect(app.hidden).toHaveCount(0);
  await expect.poll(() => app.server.reads).toBeGreaterThan(before);
  await expect(page.locator(".sync-pill:visible")).toHaveText("now");
  await expect(app.hidden).toHaveCount(0);
});

test("Refresh pressed twice over a slow save syncs once and keeps the save", async ({ page }) => {
  const app = await openCategories(page);
  await app.hide();
  const before = app.server.reads;
  await button(page).click();
  await running(page);
  await button(page).click({ force: true });
  await app.bank.release();
  await resting(page);
  await button(page).click({ force: true });
  expect(app.bank.syncs).toBe(1);
  await expect(app.hidden).toBeVisible();
  await app.save();
  await expect.poll(() => app.server.reads).toBe(before + 1);
  await expect(app.hidden).toBeVisible();
});
