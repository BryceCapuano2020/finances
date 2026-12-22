import { expect, type Page, test } from "@playwright/test";
import { fakeGet } from "./liveApi.ts";

const ENTRY = /\/assets\/index-[^/]+\.js$/;

const stubApi = async (page: Page, status = 200) => {
  const asked: string[] = [];
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    asked.push(url.pathname + url.search);
    return route.fulfill({ status, json: fakeGet(url.pathname) });
  });
  return asked;
};

const holdEntry = async (page: Page) => {
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(ENTRY, async (route) => {
    await held;
    await route.continue();
  });
  return () => release();
};

const linked = (page: Page) =>
  page
    .locator('head > link[rel="modulepreload"]')
    .evaluateAll((links) => links.map((l) => new URL((l as HTMLLinkElement).href).pathname));

const staticImports = (code: string) =>
  [...code.matchAll(/(?:\bimport|\bfrom)\s*["'`]\.\/([^"'`]+\.js)["'`]/g)].map(
    ([, file]) => `/assets/${file}`,
  );

export const firstReadTests = () => {
  for (const [hash, chunk, figure] of [
    ["#/spending", "Dashboard", ".hero-number"],
    ["#/spending/transactions", "Transactions", ".tx-block"],
    ["#/wealth", "Accounts", ".networth .num.value"],
  ] as const) {
    test(`${hash} asks for its chunk and data before the app script runs`, async ({ page }) => {
      const asked = await stubApi(page);
      const scripts: string[] = [];
      page.on("request", (r) => {
        const path = new URL(r.url()).pathname;
        if (path.startsWith("/assets/") && path.endsWith(".js")) scripts.push(path);
      });
      const release = await holdEntry(page);
      await page.goto(`/${hash}`, { waitUntil: "commit" });

      await expect.poll(() => asked.some((p) => p.startsWith("/api/snapshot"))).toBe(true);
      await expect.poll(() => scripts.some((p) => p.includes(`/${chunk}-`))).toBe(true);
      release();
      await expect(page.locator(figure).first()).toContainText(/\S/);

      const room = scripts.find((p) => p.includes(`/${chunk}-`)) as string;
      const imports = staticImports(await (await page.request.get(room)).text());
      expect(imports.length).toBeGreaterThan(0);
      expect(await linked(page)).toEqual(expect.arrayContaining([room, ...imports]));
      const reads = asked.filter((p) => !p.startsWith("/api/saved-filters"));
      const firstOnes = reads.filter(
        (p) => !/performance|logos|history|net-worth\?(?!.*accounts)/.test(p),
      );
      expect(new Set(firstOnes).size).toBe(firstOnes.length);
    });
  }

  test("the demo gets no early reads or preloads", async ({ page }) => {
    const asked = await stubApi(page);
    const release = await holdEntry(page);
    const entry = page.waitForRequest(ENTRY);
    await page.goto("/?demo#/wealth", { waitUntil: "commit" });
    await entry;
    expect(await page.evaluate(() => "ingotEarly" in window)).toBe(false);
    release();
    await expect(page.locator(".networth .num.value").first()).toContainText(/\S/);
    expect(asked).toEqual([]);
  });

  test("a refused first read reloads once and then says so, as before", async ({ page }) => {
    const asked = await stubApi(page, 401);
    await page.goto("/#/spending");
    await expect(page.getByRole("alert")).toContainText("Can't load");
    expect(asked.filter((p) => p.startsWith("/api/snapshot"))).toHaveLength(2);
  });

  test("an unreachable server offers Retry, which reads again", async ({ page }) => {
    let down = true;
    await stubApi(page);
    await page.route("**/api/**", (route) => (down ? route.abort() : route.fallback()));
    await page.goto("/#/spending");
    await expect(page.getByRole("alert")).toContainText("Can't load");
    down = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.locator(".hero-number").first()).toContainText(/\S/);
  });

  test("data waits for its room, so the figure is not held back a second time", async ({
    page,
  }) => {
    await stubApi(page);
    let release = () => undefined as void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/assets\/Accounts-[^/]+\.js$/, async (route) => {
      await held;
      await route.continue();
    });
    const answered = ["snapshot", "insights", "sync-status", "net-worth", "plaid/items"].map(
      (name) => page.waitForResponse((r) => r.url().includes(`/api/${name}`)),
    );
    await page.goto("/#/wealth", { waitUntil: "commit" });
    await Promise.all((await Promise.all(answered)).map((r) => r.finished()));
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    await expect(page.locator(".sync-pill")).toHaveCount(0);
    release();
    await expect(page.locator(".networth .num.value").first()).toContainText(/\S/);
  });
};
