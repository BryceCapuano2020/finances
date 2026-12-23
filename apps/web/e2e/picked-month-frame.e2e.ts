import { DEMO_TODAY, demoSnapshot, monthOf, type Snapshot } from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { categoryHref } from "../src/lib/hashRoute.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });

const YEAR = monthOf(DEMO_TODAY).slice(0, 4);
const demo = demoSnapshot();
const groceries = demo.categories.find((c) => c.name === "Groceries")?.id ?? "";
const charge = demo.transactions.find(
  (t) => t.categoryId === groceries && t.amountCents < 0 && !t.splits && !t.pending,
);
if (!charge) throw new Error("demo has no plain groceries charge");

const SHORT = `${YEAR}-03`;
const TALL = `${YEAR}-06`;
const EMPTY = `${YEAR}-09`;
const amounts: Record<string, number> = { [SHORT]: 2_000, [TALL]: 90_000, [EMPTY]: 0 };
const data: Snapshot = {
  ...demo,
  transactions: Array.from({ length: 11 }, (_, i) => `${YEAR}-${String(i + 1).padStart(2, "0")}`)
    .map((month) => ({ month, cents: amounts[month] ?? 40_000 }))
    .filter(({ cents }) => cents > 0)
    .map(({ month, cents }) => ({
      ...charge,
      id: `plaid:${month}`,
      date: `${month}-10`,
      amountCents: -cents,
    })),
};

const MIN_FRAME = 8;

const CHARTS = [
  {
    name: "category",
    chart: ".obj-chart-wrap",
    path: (month: string) => `${categoryHref(groceries).slice(1)}?month=${month}`,
  },
  {
    name: "year",
    chart: 'section[aria-label="Year"]',
    path: (month: string) => `/spending?p=month:${month}-01`,
  },
];

const height = async (at: Locator) => (await at.boundingBox())?.height ?? 0;
const shadow = (at: Locator) => at.evaluate((e) => getComputedStyle(e).boxShadow);

const open = async (page: Page, path: string) => {
  await openLive(page, path, { "GET /api/snapshot": (r) => r.fulfill({ json: data }) });
};

for (const width of [390, 1440]) {
  for (const { name, chart, path } of CHARTS) {
    for (const [kind, month] of [
      ["short", SHORT],
      ["tall", TALL],
      ["empty", EMPTY],
    ] as const) {
      test(`the picked ${kind} month of the ${name} chart is framed at ${width}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await open(page, path(month));
        const picked = page.locator(`${chart} .year-bar.selected`);
        await expect(picked).toHaveCount(1);
        await page.locator(`${chart} .year-bars`).scrollIntoViewIfNeeded();
        await page.mouse.move(0, 0);
        await page
          .locator(`${chart} .year-bars`)
          .screenshot({ path: `test-results/shots/frame/${name}-${kind}-${width}.png` });
        const fill = picked.locator(".year-fill");
        expect(await shadow(fill)).toContain("inset");
        expect(await shadow(picked.locator(".year-plot"))).toBe("none");
        const inside = await fill.evaluate((e) => getComputedStyle(e).backgroundColor);
        const blank = await page.evaluate(() => {
          const probe = document.body.appendChild(document.createElement("i"));
          probe.style.background = "var(--surface)";
          const colour = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return colour;
        });
        if (kind === "empty") expect(inside).toBe(blank);
        else expect(inside).not.toBe(blank);
        const tall = await height(fill);
        if (kind === "empty") expect(tall).toBe(MIN_FRAME);
        else expect(tall).toBeGreaterThanOrEqual(MIN_FRAME);
        const others = page.locator(`${chart} .year-bar:not(.selected)`).first();
        expect(await height(picked)).toBe(await height(others));
      });
    }
  }
}
