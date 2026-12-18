import type { ChangeBatch, ChangeRow } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const on = { confirmed: 1, dismissed: 0 };
const txRow = (id: string, field: string, before: unknown, after: unknown): ChangeRow =>
  ({
    entity: "transaction",
    entityId: id,
    field,
    before,
    after,
    label: "Corner Market",
  }) as ChangeRow;
const link = (over: Partial<ChangeRow>): ChangeRow =>
  ({
    entity: "payback_link",
    entityId: "manual:p1",
    field: "*",
    before: null,
    after: on,
    label: "Corner Bistro ← Sam Poe",
    date: "2026-12-04",
    amountCents: 4000,
    ...over,
  }) as ChangeRow;

const made = (id: string, minute: number, rows: ChangeRow[]): ChangeBatch => ({
  id,
  at: `2026-12-10T10:${String(59 - minute).padStart(2, "0")}:00Z`,
  actor: { kind: "user" },
  rows,
});

const SEEDED: ChangeBatch[] = [
  made("b1", 1, [{ ...txRow("t1", "reviewed", 0, 1), amountCents: -4200 }]),
  made("b2", 2, [
    { ...txRow("t2", "category_id", "groceries", "shopping"), amountCents: -500 },
    { ...txRow("t2", "reviewed", 0, 1), amountCents: -500 },
    { ...txRow("t2", "notes", "", "x"), amountCents: -500 },
  ]),
  made("b3", 3, [link({})]),
  made("b4", 4, [
    link({
      entityId: "manual:p0",
      before: on,
      after: null,
      label: "Corner Bistro ← Alex Lee",
      amountCents: 2500,
    }),
    link({ entityId: "manual:p2" }),
  ]),
  made("b5", 5, [
    link({ field: "confirmed", before: 1, after: 0 }),
    link({ field: "dismissed", before: 0, after: 1 }),
  ]),
  made("b6", 6, [
    {
      entity: "transfer_link",
      entityId: "manual:t1",
      field: "*",
      before: null,
      after: on,
      label: "Everyday Checking → Rainy Day Savings",
      date: "2026-12-05",
      amountCents: -50000,
    },
  ]),
  made("b8", 8, [
    {
      entity: "transfer_link",
      entityId: "manual:t2",
      field: "*",
      before: null,
      after: on,
      label: "Rainy Day Savings ← Everyday Checking",
      date: "2026-12-05",
      amountCents: 50000,
    },
  ]),
  made("b7", 7, [
    { entity: "payback_link", entityId: "manual:p9", field: "*", before: null, after: on },
  ]),
];

const openSeeded = (page: Page) =>
  openLive(page, "/settings/activity", {
    "GET /api/changes": (r) => r.fulfill({ json: { batches: SEEDED, next: null } }),
  });

const read = async (page: Page, id: string) => {
  const row = page.locator(".act-batch").nth(Number(id));
  return {
    obj: await row.locator(".act-obj").innerText(),
    amount: await row
      .locator(".act-total .act-amt:visible, .act-line-total .act-amt:visible")
      .allInnerTexts(),
    field: await row.locator(".act-field").allInnerTexts(),
    pills: await row.locator(".act-pill").allInnerTexts(),
  };
};

for (const size of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 375, height: 812 },
]) {
  test.describe(`Activity rows at ${size.width}`, () => {
    test.use({ viewport: size });

    test("say what changed", async ({ page }) => {
      await openSeeded(page);
      await expect(page.locator(".act-batch")).toHaveCount(8);
      expect(await read(page, "0")).toMatchObject({
        obj: "Corner Market",
        field: ["Reviewed"],
        pills: ["No", "Yes"],
      });
      expect(await read(page, "1")).toMatchObject({
        field: ["Category, Reviewed, Notes"],
        pills: ["Edited"],
      });
      expect(await read(page, "2")).toEqual({
        obj: "Payback Corner Bistro ← Sam Poe",
        amount: ["+$40"],
        field: [],
        pills: ["Linked"],
      });
      expect(await read(page, "3")).toMatchObject({ amount: ["+$40"], pills: ["Linked"] });
      expect(await read(page, "4")).toMatchObject({
        obj: "Payback Corner Bistro ← Sam Poe",
        pills: ["Unlinked"],
      });
      expect(await read(page, "5")).toEqual({
        obj: "Transfer Everyday Checking → Rainy Day Savings",
        amount: ["$500"],
        field: [],
        pills: ["Linked"],
      });
      expect(await read(page, "7")).toMatchObject({ obj: "Payback", pills: ["Linked"] });
      const html = await page.content();
      expect(html).not.toContain("payback_link:");
      expect(html).not.toContain("transfer_pair:");
    });

    test("a transfer amount is unsigned and neutral whichever side it carries", async ({
      page,
    }) => {
      await openSeeded(page);
      const rows = page.locator(".act-batch", { hasText: "Transfer" });
      await expect(rows).toHaveCount(2);
      for (const amt of await rows
        .locator(".act-total .act-amt:visible, .act-line-total .act-amt:visible")
        .all()) {
        await expect(amt).toHaveText("$500");
        await expect(amt).not.toHaveClass(/pos/);
      }
    });

    test("pills never clip", async ({ page }) => {
      test.skip(size.width > 640);
      await openSeeded(page);
      await expect(page.locator(".act-batch")).toHaveCount(8);
      const clipped = () =>
        page
          .locator(".act-pill")
          .evaluateAll((els) =>
            els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent),
          );
      expect(await clipped()).toEqual([]);
      await openDemo(page, "/settings/activity");
      await expect(page.locator(".act-batch").first()).toBeVisible();
      expect(await clipped()).toEqual([]);
    });

    test("a replaced link shows both rows in Details", async ({ page }) => {
      await openSeeded(page);
      await page.locator(".act-batch").nth(3).locator(".act-toggle").click();
      const detail = page
        .locator(".act-batch")
        .nth(3)
        .locator(".act-table tbody tr, .act-stack li");
      const text = (await detail.allInnerTexts()).join("|");
      expect(text).toContain("Alex Lee");
      expect(text).toContain("Unlinked");
      expect(text).toContain("Linked");
    });

    test("rows stay about two lines high with the pair on one line", async ({ page }) => {
      test.skip(size.width > 640);
      await openSeeded(page);
      const rows = page.locator(".act-batch");
      await expect(rows).toHaveCount(8);
      const heights = await rows.evaluateAll((els) =>
        els.map((e) => e.getBoundingClientRect().height),
      );
      for (const h of heights) expect(h).toBeLessThanOrEqual(90);
      const objs = await page.locator(".act-batch .act-obj").evaluateAll((els) =>
        els.map((e) => ({
          h: e.getBoundingClientRect().height,
          clip: e.scrollWidth > e.clientWidth,
        })),
      );
      for (const o of objs) expect(o.h).toBeLessThanOrEqual(24);
      expect(objs.some((o) => o.clip)).toBe(true);
    });

    test("amount, field and pills run left to right", async ({ page }) => {
      test.skip(size.width > 640);
      await openSeeded(page);
      const row = page.locator(".act-batch").first();
      const amount = await row.locator(".act-line-total").boundingBox();
      const field = await row.locator(".act-field").boundingBox();
      const pill = await row.locator(".act-pill").first().boundingBox();
      expect(amount && field && pill && amount.x < field.x && field.x < pill.x).toBe(true);
    });

    test("the field sits before the pills", async ({ page }) => {
      await openSeeded(page);
      const row = page.locator(".act-batch").first();
      const field = await row.locator(".act-field").boundingBox();
      const pill = await row.locator(".act-pill").first().boundingBox();
      expect(field && pill && field.x < pill.x).toBe(true);
    });
  });
}

test.describe("Activity filter name", () => {
  test("names a connection with no changes yet", async ({ page }) => {
    await openDemo(page, "/settings/activity?connection=conn2");
    await expect(page.locator(".act-filter")).toContainText("Atlas");
  });
});

test.describe("unknown filter ids", () => {
  for (const param of ["cat", "acct"]) {
    test(`?${param}=bogus is dropped from the URL`, async ({ page }) => {
      await openDemo(page, `/spending/transactions?${param}=bogus`);
      await expect(page).not.toHaveURL(new RegExp(`${param}=bogus`));
      await expect(page.locator(".day-head").first()).toBeVisible();
    });
  }

  test("a known id stays and an unknown one goes", async ({ page }) => {
    await openDemo(page, "/spending/transactions?cat=groceries&cat=bogus");
    await expect(page).toHaveURL(/cat=groceries/);
    await expect(page).not.toHaveURL(/bogus/);
  });
});

const PANEL_SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 375, height: 812 },
];

for (const size of PANEL_SIZES) {
  test.describe(`Cash flow panel at ${size.width}`, () => {
    test.use({ viewport: size, hasTouch: size.width < 600 });

    const openGroceries = async (page: Page) => {
      await openDemo(page, "/spending?view=cashflow");
      await page.getByRole("button", { name: "Categories" }).click();
      await page.locator('.sankey-node[data-id="cat:groceries"]').click();
      return page.getByRole("complementary", { name: "Groceries detail" });
    };

    test("shows one strip of 17 px figures and no plan controls", async ({ page }) => {
      const panel = await openGroceries(page);
      await expect(panel).toBeVisible();
      await expect(panel.getByRole("slider")).toHaveCount(0);
      await expect(panel.getByText("Apply to budget")).toHaveCount(0);
      const values = panel.locator(".flow-trio .value");
      const styles = await values.evaluateAll((els) =>
        els.map((e) => ({
          size: getComputedStyle(e).fontSize,
          weight: getComputedStyle(e).fontWeight,
          top: Math.round(e.getBoundingClientRect().top),
        })),
      );
      expect(styles.length).toBeGreaterThanOrEqual(2);
      for (const s of styles) expect(s).toMatchObject({ size: "17px", weight: "600" });
      expect(new Set(styles.map((s) => s.top)).size).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        size.width,
      );
    });

    for (const from of ["top", "bottom"] as const) {
      test(`a click from the ${from} brings the whole panel into view`, async ({ page }) => {
        await openDemo(page, "/spending?view=cashflow");
        await page.getByRole("button", { name: "Categories" }).click();
        const node = page.locator('.sankey-node[data-id="cat:groceries"]');
        if (from === "bottom")
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        else await page.evaluate(() => window.scrollTo(0, 0));
        await node.scrollIntoViewIfNeeded();
        await node.click();
        const panel = page.getByRole("complementary", { name: "Groceries detail" });
        await expect(panel.getByRole("heading", { name: "Groceries" })).toBeFocused();
        await expect
          .poll(async () => {
            const box = await panel.boundingBox();
            const bar = await page.locator(".tabbar").boundingBox();
            const limit = bar && bar.y > 0 ? bar.y : size.height;
            return box !== null && box.y >= 0 && box.y + box.height <= limit + 1;
          })
          .toBe(true);
      });
    }

    test("transaction rows show a logo like the Transactions list", async ({ page }) => {
      const panel = await openGroceries(page);
      await expect(panel.locator(".flow-tx li").first().locator(".logo")).toBeVisible();
    });

    test("a panel restored on reload does not scroll the page", async ({ page }) => {
      const panel = await openGroceries(page);
      await expect(panel).toBeVisible();
      await page.reload();
      await expect(page.getByRole("complementary", { name: "Groceries detail" })).toBeVisible();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });
  });
}
