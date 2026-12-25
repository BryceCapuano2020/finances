import { expect, type Page, test } from "@playwright/test";
import { demoPlaidItems } from "../src/fixtures.ts";
import { openLive, serve } from "./liveApi.ts";

const gathering = () => ({
  ...demoPlaidItems()[0],
  itemId: "new-bank",
  institutionName: "Example Bank",
  status: "preview",
  historyReady: false,
});

const open = async (page: Page) => {
  const server = {
    item: gathering(),
    asked: 0,
    reads: 0,
    failAt: 0,
    held: Promise.resolve(),
  };
  await page.clock.install();
  await openLive(page, "/settings/connections", {
    "GET /api/plaid/items": (r) => {
      server.asked += 1;
      if (server.asked === server.failAt) return r.fulfill({ status: 500, json: {} });
      return r.fulfill({ json: { items: [server.item] } });
    },
    "GET /api/snapshot": async (r) => {
      server.reads += 1;
      await server.held;
      await serve(r);
    },
  });
  await expect(page.getByText("Gathering")).toBeVisible();
  return server;
};

const show = (page: Page, state: "hidden" | "visible") =>
  page.evaluate((next) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => next });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);

const review = (page: Page) => page.getByRole("button", { name: "Review", exact: true });

test("a bank being set up is asked about until it is ready", async ({ page }) => {
  const server = await open(page);
  server.item.historyReady = true;
  await page.clock.runFor(6_000);
  await expect(review(page)).toBeVisible();
  const asked = server.asked;
  await page.clock.runFor(30_000);
  expect(server.asked).toBe(asked);
});

test("a hidden page stops asking and asks once when it comes back", async ({ page }) => {
  const server = await open(page);
  await show(page, "hidden");
  const asked = server.asked;
  await page.clock.runFor(30_000);
  expect(server.asked).toBe(asked);
  await show(page, "visible");
  await expect.poll(() => server.asked).toBe(asked + 1);
});

test("a slow read is never started a second time", async ({ page }) => {
  const server = await open(page);
  let release = () => {};
  server.held = new Promise<void>((done) => {
    release = done;
  });
  const reads = server.reads;
  server.item.historyReady = true;
  for (let i = 0; i < 3; i += 1) {
    await page.clock.runFor(5_000);
    await show(page, "hidden");
    await show(page, "visible");
  }
  await expect.poll(() => server.reads).toBe(reads + 1);
  release();
  await expect(review(page)).toBeVisible();
  expect(server.reads).toBe(reads + 1);
});

test("a bank list that fails during the read is asked for again", async ({ page }) => {
  const server = await open(page);
  server.item.historyReady = true;
  server.failAt = server.asked + 2;
  await page.clock.runFor(6_000);
  await expect(page.getByText("Can't load banks")).toBeVisible();
  await page.clock.runFor(6_000);
  await expect(review(page)).toBeVisible();
});
