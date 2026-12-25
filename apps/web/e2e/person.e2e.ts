import {
  addMonths,
  DEMO_TODAY,
  historyStart,
  monthOf,
  type Snapshot,
  type Transaction,
  windowed,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo, openTransactionRows } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ reducedMotion: "reduce" });

const NAME = "Dana Brooks";
const panelOf = (page: Page, name = NAME) =>
  page.getByRole("complementary", { name: `${name} details` });

const checkFigures = async (page: Page) => {
  await expect(page.locator(".obj-figure .label")).toHaveText("In 12 months");
  await expect(page.locator(".obj-figure .value")).toHaveText("+$60");
  await expect(page.locator(".obj-prop")).toHaveCount(0);
  await expect(page.locator(".year-avg")).toHaveCount(0);
  await expect(page.locator(".year-bar")).toHaveCount(12);
  await expect(page.locator("[data-person-transactions] .merchant-name")).toHaveText([
    "Dinner",
    "Coffee",
  ]);
};

test("a transaction opens its person, who has figures, a chart and rows", async ({ page }) => {
  await openTransactionRows(page);
  await page.locator('[data-tx-id="t-dana"] .tx-main').click();
  await page.locator("[data-open-person]").click();
  await expect(panelOf(page)).toBeVisible();
  await checkFigures(page);
  await panelOf(page).getByRole("link", { name: "Open as page" }).click();
  await expect(page).toHaveURL(/#\/spending\/person\/Dana%20Brooks/);
  await expect(page.locator("h1")).toHaveText(NAME);
  await checkFigures(page);
});

test("money both ways shows net, in, out, an average and both charts", async ({ page }) => {
  await openDemo(page, "/spending/person/Morgan%20Reyes");
  await expect(page.locator(".obj-figure .label")).toHaveText("Net 12 months");
  await expect(page.locator(".obj-prop")).toHaveCount(3);
  await expect(page.locator(".year-avg")).toHaveCount(1);
  await page.getByRole("button", { name: "Out", exact: true }).click();
  await expect(page.getByRole("button", { name: "Out", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a row in the person list opens its details", async ({ page }) => {
  await openDemo(page, "/spending/person/Dana%20Brooks");
  await page.locator("[data-person-transactions] .tx-main").first().click();
  await expect(page.getByRole("complementary", { name: "Transaction details" })).toBeVisible();
});

test("Review opens the person on the card", async ({ page }) => {
  await openDemo(page, "/review");
  const card = page.locator("[data-tx-editor]");
  for (let i = 0; i < 40; i += 1) {
    if (await card.locator("[data-open-person]").count()) break;
    await page.keyboard.press("j");
  }
  await card.locator("[data-open-person]").click();
  await expect(page.getByRole("complementary", { name: /details$/ })).toBeVisible();
});

test("search opens the person", async ({ page }) => {
  await openDemo(page, "/spending");
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("dana");
  await page.getByRole("option", { name: /Dana Brooks.*Person/ }).click();
  await expect(page.locator("h1")).toHaveText(NAME);
});

test("a name with no rows", async ({ page }) => {
  await openDemo(page, "/spending/person/Nobody%20Here");
  await expect(page.locator("h1")).toHaveText("Nobody Here");
  await expect(page.locator("[data-person-transactions]")).toHaveText("None");
});

for (const width of [320, 390]) {
  test(`fits at ${width} with a long name`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const long = "Maximiliana Featherstonehaugh Vanderbilt-Montgomery";
    await openDemo(page, `/spending/person/${encodeURIComponent(long)}`);
    await expect(page.locator("h1")).toHaveText(long);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

const openWithHistory = async (page: Page, full: Snapshot) => {
  const from = historyStart(DEMO_TODAY);
  await openLive(page, "/spending/person/Dana%20Brooks", {
    "GET /api/snapshot": (r) => {
      const asked = new URL(r.request().url()).searchParams;
      const since = asked.get("from") ?? from;
      if (since >= from) return r.fulfill({ json: windowed(full, from) });
      const to = asked.get("to") ?? DEMO_TODAY;
      const upTo = { ...full, transactions: full.transactions.filter((t) => t.date <= to) };
      return r.fulfill({ json: { ...windowed(upTo, since), asOf: to } });
    },
  });
};

test("an older row is read like on an account page and opens in Transactions", async ({ page }) => {
  const demo = demoSnapshot();
  const dana = demo.transactions.find((t) => t.id === "t-dana") as Transaction;
  const full = {
    ...demo,
    transactions: [...demo.transactions, { ...dana, id: "older", date: "2024-03-04" }],
  };
  const searches: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).searchParams.has("text")) searches.push(r.url());
  });
  await openWithHistory(page, full);
  const older = page.locator('[data-person-transactions] [data-tx-id="older"]');
  await expect(older).toContainText("Dinner");
  expect(searches).toEqual([]);
  await expect(page.getByRole("button", { name: "Load older" })).toHaveCount(0);
  await older.locator(".tx-main").click();
  await expect(page).toHaveURL(/#\/spending\/transactions/);
});

test("an average starts at the first payment, not at the first loaded one", async ({ page }) => {
  const demo = demoSnapshot();
  const dana = demo.transactions.find((t) => t.id === "t-dana") as Transaction;
  const recent = ["2026-10", "2026-11"].flatMap((month) =>
    [1, 2, 3, 4, 5, 6].map((day) => ({ ...dana, id: `${month}-${day}`, date: `${month}-0${day}` })),
  );
  const others = demo.transactions.filter((t) => !t.rawDescription.includes(dana.rawDescription));
  await openWithHistory(page, {
    ...demo,
    transactions: [...others, ...recent, { ...dana, id: "first", date: "2024-03-04" }],
  });
  await expect(page.locator(".year-avg")).toHaveCount(1);
  await expect(page.locator("[data-person-transactions] [data-tx-id]")).toHaveCount(12);
});

const openPaid = async (page: Page, older: Partial<Transaction>) => {
  const demo = demoSnapshot();
  const dana = demo.transactions.find((t) => t.id === "t-dana") as Transaction;
  const paid = { ...dana, amountCents: -1000 };
  const recent = Array.from({ length: 12 }, (_, i) => {
    const date = `${addMonths(monthOf(DEMO_TODAY), -(i % 4))}-05`;
    return { ...paid, id: `recent-${i}`, date };
  });
  const others = demo.transactions.filter((t) => !t.id.startsWith("t-dana"));
  const long = { ...paid, id: "long", date: "2024-03-04", ...older };
  const reads: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).searchParams.has("to")) reads.push(r.url());
  });
  await openWithHistory(page, { ...demo, transactions: [...others, ...recent, long] });
  return reads;
};
const listedRows = (page: Page) => page.locator("[data-person-transactions] [data-tx-id]");
const loadOlder = (page: Page) => page.getByRole("button", { name: "Load older" });

test("the average counts older months and the list waits for Load older", async ({ page }) => {
  const reads = await openPaid(page, {});
  const average = page.locator(".obj-prop", { hasText: "Average month" });
  await expect(average).toContainText("$8");
  await expect(listedRows(page)).toHaveCount(12);
  const before = reads.length;
  await loadOlder(page).click();
  await expect(listedRows(page)).toHaveCount(13);
  await expect(loadOlder(page)).toHaveCount(0);
  expect(reads).toHaveLength(before);
});

test("Load older goes away when the read found nothing older", async ({ page }) => {
  await openPaid(page, { rawDescription: "SHOP", merchant: "Shop", notes: "" });
  await expect(page.locator(".obj-prop", { hasText: "Average month" })).toContainText("$30");
  await expect(listedRows(page)).toHaveCount(12);
  await expect(loadOlder(page)).toHaveCount(0);
});

test("a wide page ends where its last row ends", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, "/spending/person/Morgan%20Reyes");
  const last = page.locator("[data-person-transactions] [data-tx-id]").last();
  await last.scrollIntoViewIfNeeded();
  const [row, end] = [await last.boundingBox(), await page.locator(".obj-page").boundingBox()];
  expect((end?.y ?? 0) + (end?.height ?? 0) - (row?.y ?? 0) - (row?.height ?? 0)).toBeLessThan(120);
});

test("a person with no rows shows only that there are none", async ({ page }) => {
  await openDemo(page, "/spending/person/Nobody%20Here");
  await expect(page.locator("[data-person-transactions]")).toHaveText("None");
  await expect(page.locator(".year-bar, .obj-figure, .obj-prop")).toHaveCount(0);
});
