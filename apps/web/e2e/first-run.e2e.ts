import { expect, type Page, type Route, test } from "@playwright/test";
import { DEMO_TODAY, demoPlaidItems, demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";
import { finishLink, linkConfig, stubPlaidLink } from "./plaidLink.ts";

test.use({ timezoneId: "UTC" });

const ROOMS = [
  { route: "/spending", title: "Spending" },
  { route: "/spending/transactions", title: "Spending" },
  { route: "/review", title: "Review" },
  { route: "/budget", title: "Budget" },
  { route: "/wealth", title: "Wealth" },
];

const emptySnapshot = () => ({
  asOf: DEMO_TODAY,
  accounts: [],
  categories: demoSnapshot().categories,
  transactions: [],
  budget: [],
  recurring: [],
  rules: [],
  holdings: [],
  tags: [],
});

const respondWith =
  (body: () => unknown) =>
  (r: Route): Promise<void> =>
    r.fulfill({ json: body() });

const server = (items: unknown[] = []) => {
  const state = { items, snapshot: emptySnapshot() as unknown };
  const overrides = {
    "GET /api/snapshot": respondWith(() => state.snapshot),
    "GET /api/plaid/items": respondWith(() => ({ items: state.items })),
    "GET /api/transactions": respond(200, []),
    "GET /api/net-worth": respond(200, []),
    "GET /api/sync-status": respond(200, {}),
  };
  return { state, overrides };
};

type State = ReturnType<typeof server>["state"];

const addBank = (page: Page) => page.getByRole("main").getByRole("button", { name: "Add bank" });

const linkBank = async (page: Page, url: string, linked: (this: State) => void) => {
  const { state, overrides } = server();
  await stubPlaidLink(page);
  await openLive(page, url, {
    ...overrides,
    "POST /api/plaid/link-token": respond(200, { linkToken: "link-new" }),
    "POST /api/plaid/exchange": async (r) => {
      linked.call(state);
      await r.fulfill({ json: { itemId: "item1" } });
    },
  });
  await addBank(page).press("Enter");
  await expect.poll(() => linkConfig(page)).toMatchObject({ token: "link-new" });
  await finishLink(page, "public-1", { name: "Example Bank", institution_id: "ins_1" });
};

for (const { route, title } of ROOMS)
  test(`${route} with no data says what it is and offers one button`, async ({ page }) => {
    await openLive(page, route, server().overrides);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(addBank(page)).toBeVisible();
    const main = page.getByRole("main");
    await expect(main.locator("p")).toHaveCount(1);
    await expect(main.locator(".empty").getByRole("button")).toHaveCount(1);
    await expect(main).not.toContainText(/\d|—/);
  });

test("an object address and an open panel show the first run too", async ({ page }) => {
  await openLive(page, "/spending/category/groceries?tx=gone", server().overrides);
  await expect(addBank(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the first run goes away after Add bank brings data", async ({ page }) => {
  await linkBank(page, "/wealth", function (this: State) {
    this.items = demoPlaidItems();
    this.snapshot = demoSnapshot();
  });
  await expect(page.locator(".empty")).toHaveCount(0);
  await expect(page.getByRole("main").locator(".card").first()).toBeVisible();
});

test("a linked bank with nothing yet points to Connections, not to a second link", async ({
  page,
}) => {
  const [item] = demoPlaidItems();
  await openLive(
    page,
    "/spending",
    server([{ ...item, status: "preview", historyReady: true, error: null }]).overrides,
  );
  await expect(page.getByRole("main")).toContainText("Needs review");
  await expect(addBank(page)).toHaveCount(0);
  await page.getByRole("main").getByRole("link", { name: "Connections" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Connections");
});

test("no first run while the data is still loading or the bank list failed", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  const { overrides } = server();
  await openLive(page, "/wealth", {
    ...overrides,
    "GET /api/snapshot": async (r) => {
      await held;
      await r.fulfill({ json: emptySnapshot() });
    },
    "GET /api/plaid/items": respond(500, { error: "down" }),
  });
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.locator(".empty")).toHaveCount(0);
  release();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wealth");
  await expect(page.locator(".empty")).toHaveCount(0);
});

test("at phone width the Transactions title clears the page switch", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLive(page, "/spending/transactions", server().overrides);
  await expect(addBank(page)).toBeVisible();
  const pages = await page.getByRole("navigation", { name: "Spending" }).boundingBox();
  const title = await page.getByRole("heading", { level: 1 }).boundingBox();
  expect(title?.y).toBeGreaterThanOrEqual((pages?.y ?? 0) + (pages?.height ?? 0));
});

test("Settings keeps its pages, with no sync status before there is a bank", async ({ page }) => {
  await openLive(page, "/spending", server().overrides);
  await expect(addBank(page)).toBeVisible();
  await expect(page.locator(".sync-pill")).toHaveCount(0);
  await page.goto("/#/settings/connections");
  await expect(page.getByText("No banks")).toBeVisible();
  await expect(page.locator(".empty")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sources" })).toBeHidden();
});

test("a bank still loading is read again until its data arrives", async ({ page }) => {
  const [item] = demoPlaidItems();
  const { state, overrides } = server([
    { ...item, status: "preview", historyReady: false, error: null },
  ]);
  await openLive(page, "/wealth", overrides);
  await expect(page.getByRole("main")).toContainText("Loading history");
  state.items = demoPlaidItems();
  state.snapshot = demoSnapshot();
  await page.clock.runFor(6_000);
  await expect(page.locator(".empty")).toHaveCount(0);
});

test("focus stays on the page after Add bank replaces its button", async ({ page }) => {
  const [item] = demoPlaidItems();
  await linkBank(page, "/wealth", function (this: State) {
    this.items = [{ ...item, status: "preview", historyReady: false, error: null }];
  });
  await expect(page.getByRole("main")).toContainText("Loading history");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

const firstRunFiles = (page: Page) => {
  const files: string[] = [];
  page.on("request", (r) => {
    if (/\/assets\/FirstRun-[^/]+\.js$/.test(r.url())) files.push(r.url());
  });
  return files;
};

// Set once every part fetched after the first paint has settled.
const prefetched = (page: Page) => page.locator("html[data-prefetched]").waitFor();

test("a person with data never fetches the first run file", async ({ page }) => {
  const files = firstRunFiles(page);
  await openLive(page, "/spending");
  await prefetched(page);
  for (const { route } of [...ROOMS, { route: "/settings/rules" }]) {
    await page.goto(`/#${route}`);
    await expect(page.locator(`main[data-route="${route}"] h1`)).toBeVisible();
  }
  expect(files).toEqual([]);
});

test("a person without data fetches the first run file and sees first run", async ({ page }) => {
  const files = firstRunFiles(page);
  await openLive(page, "/spending", server().overrides);
  await expect(addBank(page)).toBeVisible();
  await prefetched(page);
  expect(files).toHaveLength(1);
});
