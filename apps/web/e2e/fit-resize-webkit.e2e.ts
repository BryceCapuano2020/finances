import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test.use({ browserName: "webkit", timezoneId: "UTC" });

const NAMES = [
  "Harbor Ramen Group",
  "Northern Lights Community Credit",
  "Mountain View Veterinary Hospital",
  "Visaconnectcornercafeabc",
  "Riverside Family Dental and Orthodontic Partners",
];

const longNames = () => {
  const snapshot = demoSnapshot();
  snapshot.transactions = snapshot.transactions.map((t, i) => ({
    ...t,
    merchant: NAMES[i % NAMES.length] as string,
  }));
  return snapshot;
};

const open = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 844 });
  const snapshot = longNames();
  await openLive(
    page,
    "/spending/transactions",
    {
      "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
      "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    },
    "shifted",
  );
  await expect(page.locator(".tx-block").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
};

const names = (page: Page) =>
  page.locator(".tx-block .merchant-name").evaluateAll((els) =>
    els
      .filter((el) => {
        const box = el.getBoundingClientRect();
        return box.bottom > 0 && box.top < innerHeight;
      })
      .map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const style = getComputedStyle(el);
        const cut = range.getBoundingClientRect().width > el.getBoundingClientRect().width;
        return {
          id: el.closest("[data-tx-id]")?.getAttribute("data-tx-id"),
          size: style.fontSize,
          line: style.lineHeight,
          title: el.getAttribute("title"),
          cut,
        };
      }),
  );

const settled = async (page: Page) => {
  let last = "";
  await expect
    .poll(async () => {
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      const now = JSON.stringify(await names(page));
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return names(page);
};

for (const [from, to] of [
  [1440, 390],
  [1440, 320],
  [1000, 390],
  [390, 320],
  [320, 390],
  [320, 1440],
  [390, 1440],
  [950, 1440],
  [901, 1279],
  [660, 900],
] as const) {
  test(`names after ${from} to ${to} read as on a fresh load`, async ({ page, context }) => {
    const freshPage = await context.newPage();
    await open(freshPage, to);
    const fresh = await settled(freshPage);
    await freshPage.close();
    await open(page, from);
    await settled(page);
    await page.setViewportSize({ width: to, height: 844 });
    await expect
      .poll(async () => {
        const after = await names(page);
        return after.filter((row) => {
          const match = fresh.find((other) => other.id === row.id);
          return match && JSON.stringify(match) !== JSON.stringify(row);
        });
      })
      .toEqual([]);
  });
}

const scrolledThrough = async (page: Page) => {
  const seen = new Map<string, unknown>();
  for (let y = 0; y <= 6000; y += 500) {
    await page.evaluate((to) => window.scrollTo(0, to), y);
    for (const row of await settled(page)) seen.set(row.id ?? "", row);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await settled(page);
  return seen;
};

for (const [width, other] of [
  [390, 844],
  [320, 390],
] as const) {
  test(`names scrolled past read whole after ${width} to ${other} and back`, async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, width);
    const fresh = await scrolledThrough(page);
    for (const next of [other, width]) {
      await page.setViewportSize({ width: next, height: 844 });
      await settled(page);
    }
    const after = await scrolledThrough(page);
    const wrong = [...after].filter(
      ([id, row]) => JSON.stringify(row) !== JSON.stringify(fresh.get(id)),
    );
    expect(wrong).toEqual([]);
  });
}
