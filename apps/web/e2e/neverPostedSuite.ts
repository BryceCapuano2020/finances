import { windowed } from "@finances/core";
import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const HOLD = "monarch:hold";

const withHold = (held = true) => {
  const base = demoSnapshot();
  const feed = base.transactions.find((t) => t.amountCents < 0 && !t.pending);
  if (!feed) throw new Error("demo has no posted charge");
  const hold = {
    ...feed,
    id: HOLD,
    date: "2026-12-01",
    amountCents: -10_000,
    merchant: "Harbor Fuel Hold",
    rawDescription: "HARBOR FUEL HOLD",
    pending: true,
    reviewed: true,
  };
  const { splits: _splits, countAsSpending: _count, ...row } = hold;
  const bank = { ...feed, id: "plaid:later", date: "2026-12-09", merchant: "Corner Grocer" };
  const earlier = { ...bank, id: "plaid:earlier", date: "2026-11-20" };
  const fuel = {
    ...bank,
    id: "plaid:fuel",
    date: "2026-12-04",
    amountCents: -4_300,
    merchant: "Harbor Fuel Hold",
    rawDescription: "HARBOR FUEL",
  };
  const snapshot = {
    ...base,
    accounts: base.accounts.map((a) =>
      a.id === feed.accountId ? { ...a, source: "plaid" as const } : a,
    ),
    transactions: [...(held ? [row] : []), bank, earlier, fuel, ...base.transactions].sort((a, b) =>
      b.date.localeCompare(a.date),
    ),
  };
  return snapshot;
};

const open = async (page: Page, held = true, route = "/spending/transactions") => {
  const snapshot = withHold(held);
  const sent: string[] = [];
  await openLive(page, route, {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
    [`PATCH /api/transactions/${HOLD}`]: (r: Route) => {
      sent.push(r.request().postData() ?? "");
      return r.fulfill({ json: {} });
    },
  });
  return sent;
};

const tagged = (rows: ReturnType<Page["locator"]>) =>
  expect(rows.getByText("Never posted", { exact: true })).toHaveCount(1);

const figures = async (page: Page, held: boolean) => {
  const category = withHold().transactions.find((t) => t.id === HOLD)?.categoryId ?? "";
  const text = async (selector: string) => {
    await expect(page.locator(selector)).toHaveCount(1);
    await expect(page.locator(selector)).not.toHaveText("$0");
    return (await page.locator(selector).textContent()) ?? "";
  };

  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, held, "/spending");
  const day = page.locator('.cal-day[data-date="2026-12-01"]');
  const calendar = (await day.locator(".cal-amt").textContent()) ?? "";
  await day.click();
  const dayList = await text(".day-list .total");
  if (held) await tagged(page.locator(".day-list"));

  await page.goto("/#/spending/transactions");
  const list = await text('section[aria-label="2026-12-01"] .day-head');
  const row = page.locator(`.tx-block[data-tx-id="${HOLD}"]`);
  if (held) {
    await tagged(row);
    await row.locator(".tx-main").click();
    await tagged(page.locator(".drawer"));
    await expect(page.locator(".drawer").getByRole("button", { name: "Add bill" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    await page.locator(".palette-input").fill("Harbor Fuel");
    const hit = page.locator(".palette-list [role=option]", { hasText: "Tue, Dec 1" });
    await tagged(hit);
    await page.keyboard.press("Escape");
  }

  await page.goto(`/#/spending/merchant/${encodeURIComponent("Harbor Fuel Hold")}`);
  await page.mouse.move(0, 0);
  const merchant = await text(".obj-page .obj-figure .value");
  const chart = await page
    .locator('.obj-chart-wrap [aria-label^="Dec "]')
    .getAttribute("aria-label");

  await page.goto(`/#/spending/category/${encodeURIComponent(category)}`);
  const categoryFigure = await text(".obj-page .obj-figure .value");
  if (held)
    await expect(page.locator(`[data-category-transactions] [data-tx-id="${HOLD}"]`)).toHaveCount(
      0,
    );

  return { calendar, dayList, list, merchant, chart, category: categoryFigure };
};

const loadedYear = () => {
  const whole = withHold();
  const moved = whole.categories.find((c) => c.kind === "transfer")?.id ?? "";
  const earlier = whole.transactions.find((t) => t.id === "plaid:earlier");
  if (!earlier) throw new Error("no earlier bank row");
  const full = {
    ...whole,
    transactions: [
      ...whole.transactions.map((t) => (t.id === HOLD ? { ...t, categoryId: moved } : t)),
      { ...earlier, id: "plaid:long-ago", date: "2020-01-01" },
    ],
  };
  return windowed(full as never, "2026-01-01");
};

export const defineNeverPostedTests = () => {
  test("a charge refiled out of transfers is tagged without a reload", async ({ page }) => {
    const snapshot = loadedYear();
    await openLive(page, "/spending/transactions", {
      "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
      "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
      [`PATCH /api/transactions/${HOLD}`]: (r: Route) => r.fulfill({ json: {} }),
    });
    const row = page.locator(`.tx-block[data-tx-id="${HOLD}"]`);
    const tag = row.getByText("Never posted", { exact: true });
    await row.locator(".tx-main").click();
    await expect(tag).toHaveCount(0);
    await pick(page.locator(".drawer"), "Category", "Restaurants");
    await expect(tag).toHaveCount(1);
  });

  test("a never posted charge changes no figure on any screen", async ({ page, context }) => {
    const without = await figures(page, false);
    const other = await context.newPage();
    expect(await figures(other, true)).toEqual(without);
    expect(without.merchant).toBe("$43");
  });

  for (const size of SIZES)
    test(`a charge that never posted is tagged and can be included at ${size.width}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(size);
      const sent = await open(page);
      const row = page.locator(`.tx-block[data-tx-id="${HOLD}"]`);
      const tag = row.getByText("Never posted", { exact: true });
      await tag.scrollIntoViewIfNeeded();
      await expect(tag).toBeVisible();
      const box = await tag.boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= size.width).toBe(true);
      await expect(row).toHaveAttribute("data-counted", "none");
      await page.screenshot({
        path: info.outputPath(`never-posted-${size.width}.png`),
        scale: "device",
        animations: "disabled",
      });

      await row.locator(".tx-main").click();
      const hidden = page.locator(".panel-toggles .check-btn", { hasText: "Exclude from reports" });
      await expect(hidden).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.locator(".drawer").getByText("Never posted", { exact: true }),
      ).toBeVisible();
      await hidden.click();
      await expect(tag).toHaveCount(0);
      await expect(row).not.toHaveAttribute("data-counted", "none");
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(tag).toHaveCount(1);
      await expect
        .poll(() => sent)
        .toEqual(['{"countAsSpending":true}', '{"countAsSpending":null}']);
    });
};
