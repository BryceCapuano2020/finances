import { demoSnapshot, reviewQueue } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const queued = (snapshot: ReturnType<typeof demoSnapshot>) =>
  new Set(reviewQueue(snapshot).map((item) => item.transaction.id));

const rows = (page: Page) =>
  page.locator(".tx-block").evaluateAll((els) =>
    els.map((el) => ({
      id: el.getAttribute("data-tx-id") ?? "",
      dot: getComputedStyle(el, "::before").content !== "none",
    })),
  );

const open = async (page: Page, snapshot: ReturnType<typeof demoSnapshot>) => {
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
  });
  await page.locator(".tx-block").first().waitFor();
};

for (const width of [1440, 390]) {
  test(`a row has a dot exactly when it is in the Review list at ${width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const snapshot = demoSnapshot();
    const queue = queued(snapshot);
    await open(page, snapshot);
    const shown = await rows(page);
    expect(shown.some((row) => row.dot)).toBe(true);
    // The demo has unreviewed rows that never go to Review, such as pending charges.
    const skipped = snapshot.transactions.filter((t) => !t.reviewed && !queue.has(t.id));
    expect(shown.some((row) => skipped.some((t) => t.id === row.id))).toBe(true);
    for (const row of shown) expect(row.dot, row.id).toBe(queue.has(row.id));
    await page.screenshot({ path: info.outputPath("dots.png") });
  });
}

test("no row has a dot when Review is empty", async ({ page }) => {
  const demo = demoSnapshot();
  const queue = queued(demo);
  const snapshot = {
    ...demo,
    // A held credit leaves Review once it is decided, not when it is marked reviewed.
    transactions: demo.transactions.map((t) =>
      queue.has(t.id) ? { ...t, reviewed: true, countAsSpending: t.countAsSpending ?? true } : t,
    ),
  };
  expect(queued(snapshot).size).toBe(0);
  await open(page, snapshot);
  const shown = await rows(page);
  expect(
    shown.some((row) => snapshot.transactions.some((t) => t.id === row.id && !t.reviewed)),
  ).toBe(true);
  expect(shown.filter((row) => row.dot)).toEqual([]);
});

test("marking a row reviewed takes its dot away, and undoing brings it back", async ({ page }) => {
  await openLive(page, "/spending/transactions");
  const first = page.locator(".tx-block.unreviewed").first();
  const id = await first.getAttribute("data-tx-id");
  const row = page.locator(`.tx-block[data-tx-id="${id}"]`);
  await row.hover();
  await row.locator(".check-btn").click();
  await expect(row).not.toHaveClass(/unreviewed/);
  await row.locator(".check-btn").click();
  await expect(row).toHaveClass(/unreviewed/);
});

test("the category panel dots the same rows", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const snapshot = demoSnapshot();
  const queue = queued(snapshot);
  await openLive(page, "/spending", {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
  });
  await page
    .locator('.breakdown li[data-category="Groceries"] [data-open-category]')
    .first()
    .click();
  const list = page.locator("[data-category-transactions]");
  await list.locator(".tx-block").first().waitFor();
  for (const row of await rows(page)) expect(row.dot, row.id).toBe(queue.has(row.id));
});
