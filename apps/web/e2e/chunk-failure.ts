import { expect, type Page, type Route, test } from "@playwright/test";
import { fakeGet } from "./liveApi.ts";

const APP_SCRIPT = /\/assets\/(index|shared)-[^/]+\.js$/;
const APP_SCRIPT_MS = 300;

const ROOMS = [
  { hash: "#/spending", chunk: /\/assets\/Dashboard-[^/]+\.js$/, figure: ".hero-number" },
  { hash: "#/wealth", chunk: /\/assets\/Accounts-[^/]+\.js$/, figure: ".networth .num.value" },
] as const;

const FAILURES: Record<string, (route: Route) => Promise<void>> = {
  blocked: (route) => route.abort(),
  "a 404": (route) => route.fulfill({ status: 404, body: "gone" }),
  "the HTML page": (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" }),
};

const ORDERS = [
  { name: "data first", apiMs: 80, chunkMs: 500 },
  { name: "chunk failure first", apiMs: 600, chunkMs: 0 },
];

const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const open = async (
  page: Page,
  hash: string,
  chunk: RegExp,
  apiMs: number,
  answer: (route: Route) => Promise<void>,
) => {
  const documents: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "document") documents.push(r.url());
  });
  await page.route("**/api/**", async (route) => {
    await later(apiMs);
    await route.fulfill({ json: fakeGet(new URL(route.request().url()).pathname) });
  });
  await page.route(APP_SCRIPT, async (route) => {
    await later(APP_SCRIPT_MS);
    await route.continue();
  });
  await page.route(chunk, answer);
  await page.goto(`/${hash}`, { waitUntil: "commit" });
  return documents;
};

const settlesOnTheError = async (page: Page, documents: string[]) => {
  await expect.poll(() => documents.length, { timeout: 10_000 }).toBe(2);
  await expect(page.getByRole("alert")).toContainText("Something broke");
  await page.waitForLoadState("networkidle", { timeout: 10_000 });
  expect(documents).toHaveLength(2);
};

export const chunkFailureTests = () => {
  for (const room of ROOMS)
    for (const [failure, answer] of Object.entries(FAILURES))
      for (const order of ORDERS)
        test(`${room.hash} reloads once when its chunk is ${failure}, ${order.name}`, async ({
          page,
        }) => {
          const documents = await open(page, room.hash, room.chunk, order.apiMs, async (route) => {
            await later(order.chunkMs);
            await answer(route);
          });
          await settlesOnTheError(page, documents);
        });

  for (const room of ROOMS)
    test(`${room.hash} recovers from one failed chunk, and can again later`, async ({
      page,
      browserName,
    }) => {
      let failingLoad = 1;
      let loads = 0;
      page.on("request", (r) => {
        if (r.resourceType() === "document") loads += 1;
      });
      const documents = await open(page, room.hash, room.chunk, 80, async (route) => {
        if (loads === failingLoad) return route.abort();
        const response = await route.fetch();
        return route.fulfill({
          response,
          headers: { ...response.headers(), "cache-control": "no-store" },
        });
      });
      await expect(page.locator(room.figure).first()).toContainText(/\S/);
      expect(documents).toHaveLength(2);
      await expect
        .poll(() => page.evaluate(() => sessionStorage.getItem("finances-reloaded")))
        .toBeNull();
      if (browserName === "webkit") return;
      await page.waitForLoadState("networkidle");
      failingLoad = 3;
      await page.reload();
      await expect.poll(() => documents.length).toBe(4);
      await expect(page.locator(room.figure).first()).toContainText(/\S/);
    });

  const RULES = /\/assets\/Rules-[^/]+\.js$/;
  const openRules = (page: Page) =>
    page.evaluate(() => {
      window.location.hash = "#/settings/rules";
    });

  test("a screen nobody opened fails without reloading, and once when opened", async ({ page }) => {
    const documents = await open(page, "#/spending", RULES, 80, (route) => route.abort());
    await expect(page.locator(".hero-number").first()).toContainText(/\S/);
    await page.waitForLoadState("networkidle", { timeout: 10_000 });
    expect(documents).toHaveLength(1);
    await openRules(page);
    await settlesOnTheError(page, documents);
  });

  test("a tab left open across a deploy gets the new screen with one reload", async ({ page }) => {
    let loads = 0;
    page.on("request", (r) => {
      if (r.resourceType() === "document") loads += 1;
    });
    const documents = await open(page, "#/spending", RULES, 80, (route) =>
      loads === 1 ? route.abort() : route.continue(),
    );
    await page.waitForLoadState("networkidle", { timeout: 10_000 });
    await openRules(page);
    await expect(page.locator("main h1")).toContainText("Rules");
    expect(documents).toHaveLength(2);
  });

  test("Retry on the error screen works once the server is back", async ({ page }) => {
    let down = true;
    const documents = await open(page, "#/spending", ROOMS[0].chunk, 80, (route) =>
      down ? route.abort() : route.continue(),
    );
    await settlesOnTheError(page, documents);
    down = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.locator(ROOMS[0].figure).first()).toContainText(/\S/);
    expect(documents).toHaveLength(3);
  });

  const SLOW = {
    panel: {
      hash: "#/spending?categoryPage=groceries",
      chunk: /\/assets\/ObjectView-[^/]+\.js$/,
      early: (page: Page) => page.locator(".hero-number").first(),
    },
    room: {
      hash: "#/spending",
      chunk: ROOMS[0].chunk,
      early: (page: Page) => page.getByRole("img", { name: "Items waiting" }),
    },
  };
  for (const [name, slow] of Object.entries(SLOW))
    test(`a slow ${name} file does not hold back what is already there`, async ({ page }) => {
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const documents = await open(page, slow.hash, slow.chunk, 80, async (route) => {
        await held;
        await route.continue();
      });
      await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
      await expect(slow.early(page)).toBeVisible();
      release();
      await expect(page.locator(".hero-number").first()).toContainText(/\S/);
      expect(documents).toHaveLength(1);
    });

  test("a room file that never answers does not hold the other rooms", async ({ page }) => {
    await open(page, "#/spending", ROOMS[0].chunk, 80, () => new Promise(() => {}));
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Wealth" })
      .click();
    await expect(page.locator(ROOMS[1].figure).first()).toContainText(/\S/);
  });

  test("a style sheet that failed in the background is there when the room opens", async ({
    page,
  }) => {
    let asked = 0;
    const sheet = /\/assets\/Schedule-[^/]+\.css$/;
    const documents = await open(page, "#/spending", sheet, 80, (route) => {
      asked += 1;
      return asked === 1 ? route.abort() : route.continue();
    });
    await page.waitForLoadState("networkidle", { timeout: 10_000 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      window.location.hash = "#/budget/schedule";
    });
    await expect(page.locator("main h1")).toContainText(/\S/);
    await expect
      .poll(() =>
        page
          .evaluate(() =>
            [...document.styleSheets].some(
              (s) => s.href?.includes("/assets/Schedule-") && s.cssRules.length > 0,
            ),
          )
          .catch(() => false),
      )
      .toBe(true);
    expect(asked).toBe(2);
    expect(documents).toHaveLength(1);
  });

  test("a panel that cannot load reloads once", async ({ page }) => {
    const documents = await open(
      page,
      "#/wealth?categoryPage=groceries",
      /\/assets\/ObjectView-[^/]+\.js$/,
      80,
      (route) => route.abort(),
    );
    await expect.poll(() => documents.length, { timeout: 10_000 }).toBe(2);
    await page.waitForLoadState("networkidle", { timeout: 10_000 });
    expect(documents).toHaveLength(2);
  });
};
