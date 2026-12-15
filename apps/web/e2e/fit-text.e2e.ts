import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC", viewport: { width: 375, height: 800 } });

const GLUED = "Visaconnectcornercafeabc";
const SHOT_DIR = process.env.FIT_SHOTS;

const glued = (listOnly = false) => {
  const snapshot = demoSnapshot();
  snapshot.transactions = snapshot.transactions.map((t) => ({ ...t, merchant: GLUED }));
  return {
    contentType: "application/json",
    body: JSON.stringify(listOnly ? snapshot.transactions : snapshot),
  };
};

const openGlued = async (page: Page, route: string) => {
  await openLive(page, route, {
    "GET /api/snapshot": (r) => r.fulfill(glued()),
    "GET /api/transactions": (r) => r.fulfill(glued(true)),
  });
  await page.locator("main h1").waitFor();
};

const expectWhole = async (name: ReturnType<Page["locator"]>) => {
  await expect(name).toBeVisible();
  const box = await name.evaluate((el) => {
    const style = getComputedStyle(el);
    const range = document.createRange();
    range.selectNodeContents(el);
    return {
      fontSize: Number.parseFloat(style.fontSize),
      cut: range.getBoundingClientRect().width > el.getBoundingClientRect().width,
      lines: Math.round(range.getBoundingClientRect().height / Number.parseFloat(style.lineHeight)),
      title: el.getAttribute("title"),
      base: Number.parseFloat(el.dataset.base ?? "0"),
    };
  });
  expect(box.lines).toBe(1);
  expect(box.cut).toBe(false);
  expect(box.title).toBeNull();
  return box.fontSize;
};

test("a glued name is whole on one line in the Transactions list", async ({ page }) => {
  await openGlued(page, "/spending/transactions");
  const name = page.locator(".tx-block .merchant-name", { hasText: GLUED }).first();
  const size = await expectWhole(name);
  expect(size).toBeGreaterThanOrEqual(0.75 * 14);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/transactions-375.png` });
});

test("a glued name is whole on one line on the Review card", async ({ page }) => {
  await openGlued(page, "/review");
  const title = page.locator(".rv-card h2.merchant-name", { hasText: GLUED }).first();
  const size = await expectWhole(title);
  expect(size).toBeGreaterThanOrEqual(15);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/review-375.png` });
});
