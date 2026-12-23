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

const openGlued = async (page: Page, route: string, fontGate?: Promise<void>) => {
  // A held font file makes the font arrive after the first fit, which is the slow-machine order.
  if (fontGate) {
    await page.route("**/*.woff2", async (r) => {
      await fontGate;
      await r.continue();
    });
  }
  // Real timers: the fit hook refits in requestAnimationFrame, which a fake clock drives by fake time.
  await openLive(
    page,
    route,
    {
      "GET /api/snapshot": (r) => r.fulfill(glued()),
      "GET /api/transactions": (r) => r.fulfill(glued(true)),
    },
    "shifted",
    // The page load waits for a held font, so a held font opens on commit.
    fontGate ? "commit" : "load",
  );
  await page.locator("main h1").waitFor();
};

const measure = (name: ReturnType<Page["locator"]>) =>
  name.evaluate((el) => {
    const style = getComputedStyle(el);
    const range = document.createRange();
    range.selectNodeContents(el);
    return {
      fontSize: Number.parseFloat(style.fontSize),
      cut: range.getBoundingClientRect().width > el.getBoundingClientRect().width,
      lines: Math.round(range.getBoundingClientRect().height / Number.parseFloat(style.lineHeight)),
      title: el.getAttribute("title"),
      pageWider: document.documentElement.scrollWidth > 375,
    };
  });

// The name refits after fonts load and layout settles. Wait on that state, not on a moment in
// time: wait until the font is loaded (document.fonts.ready can resolve before a load starts),
// then retry the measurement until the name is whole and the page is no wider than the phone.
// The size we return comes from the same measurement that passed, so a later refit cannot slip
// in between check and read.
const expectWhole = async (name: ReturnType<Page["locator"]>) => {
  await expect(name).toBeVisible();
  await name.page().waitForFunction(() => document.fonts.check("700 20px 'Inter Variable'", "a"));
  let whole = await measure(name);
  await expect
    .poll(async () => {
      whole = await measure(name);
      return whole;
    })
    .toMatchObject({ lines: 1, cut: false, title: null, pageWider: false });
  return whole.fontSize;
};

test("a glued name is whole on one line in the Transactions list", async ({ page }) => {
  await openGlued(page, "/spending/transactions");
  const name = page.locator(".tx-block .merchant-name", { hasText: GLUED }).first();
  const size = await expectWhole(name);
  expect(size).toBeGreaterThanOrEqual(0.75 * 14);
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/transactions-375.png` });
});

test("a glued name is whole on one line on the Review card", async ({ page }) => {
  await openGlued(page, "/review");
  const title = page.locator(".rv-card h2.merchant-name", { hasText: GLUED }).first();
  const size = await expectWhole(title);
  expect(size).toBeGreaterThanOrEqual(15);
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/review-375.png` });
});

test("a glued name is refit when the font arrives after the first fit", async ({ page }) => {
  // Until Inter loads, the name is set in a narrow stand-in, so the first fit leaves it large.
  // Loading Inter widens the text without changing the box, and the name must refit anyway.
  await page.addInitScript(() => {
    const style = document.createElement("style");
    style.textContent = `@font-face { font-family: "Stand-in"; src: local("Arial"), local("Liberation Sans"), local("DejaVu Sans"), local("Helvetica"), local("Inter"); size-adjust: 60%; }
      .merchant-name { font-family: "Inter Variable", "Stand-in", sans-serif !important; }`;
    const add = () => document.documentElement.append(style);
    if (document.documentElement) add();
    else
      new MutationObserver((_, observer) => {
        observer.disconnect();
        add();
      }).observe(document, { childList: true });
  });
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await openGlued(page, "/review", gate);
  const title = page.locator(".rv-card h2.merchant-name", { hasText: GLUED }).first();
  await expect(title).toBeVisible();
  await expect.poll(() => measure(title)).toMatchObject({ fontSize: 20, cut: false });
  release();
  const size = await expectWhole(title);
  expect(size).toBeGreaterThanOrEqual(15);
});

test("a width change refits many shrunk names in a few layouts, not one per row", async ({
  page,
}) => {
  const snapshot = demoSnapshot();
  snapshot.transactions = snapshot.transactions.map((t) => ({
    ...t,
    merchant: "Harbor Valley Northern Community Credit Family Dental",
  }));
  await page.setViewportSize({ width: 375, height: 6000 });
  await openLive(
    page,
    "/spending/transactions",
    {
      "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
      "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    },
    "shifted",
  );
  const shrunk = page.locator('.merchant-name[style*="font-size"]');
  await expect.poll(() => shrunk.count()).toBeGreaterThan(60);
  const client = await page.context().newCDPSession(page);
  await client.send("Performance.enable");
  const layouts = async () => {
    const { metrics } = await client.send("Performance.getMetrics");
    return metrics.find((m) => m.name === "LayoutCount")?.value ?? 0;
  };
  const before = await layouts();
  await page.setViewportSize({ width: 376, height: 6000 });
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  expect((await layouts()) - before).toBeLessThanOrEqual(60);
});
