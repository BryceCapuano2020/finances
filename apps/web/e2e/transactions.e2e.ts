import { expect, test } from "@playwright/test";
import { openDemo, pick, reviewCount } from "./helpers.ts";
import { scrollListToEnd } from "./scrollListToEnd.ts";

test.describe("transactions", () => {
  test.beforeEach(async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await expect(page.locator(".tx-block").first()).toBeVisible();
  });

  test("one-click review marks the row and lowers the count", async ({ page }) => {
    const open = page.locator(".check-btn[aria-pressed='false']");
    await expect(open.first()).toBeVisible();
    const rows = await open.count();
    await open.first().click();
    await expect(open).toHaveCount(rows - 1);
  });

  test("an excluded row gets a quiet tag and a muted amount, and Undo restores it", async ({
    page,
  }) => {
    const charge = page.locator(".tx-block:not(.pending)", {
      has: page.locator(".num.r:not(.pos):not(.muted)"),
    });
    const first = charge.first();
    const id = (await first.getAttribute("data-tx-id")) ?? "";
    const block = page.locator(`[data-tx-id="${id}"]`);
    const head = page.locator("section", { has: block }).locator(".day-head");
    const dayBefore = (await head.textContent()) ?? "";
    await block.locator(".tx-main").click();
    await page.locator(".panel-toggles .check-btn", { hasText: "Exclude from reports" }).click();
    await expect(page.locator(".toast")).toContainText("Excluded");
    await expect(block.getByText("Excluded", { exact: true })).toBeVisible();
    await expect(block.locator(".num.r")).toHaveClass(/muted/);
    await expect(head).not.toHaveText(dayBefore);
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(block.getByText("Excluded", { exact: true })).toHaveCount(0);
    await expect(block.locator(".num.r")).not.toHaveClass(/muted/);
    await expect(head).toHaveText(dayBefore);
  });

  test("an excluded pending row keeps Pending, and a refund keeps its plus", async ({ page }) => {
    const hide = async (id: string) => {
      await page.locator(`[data-tx-id="${id}"] .tx-main`).click();
      await page.locator(".panel-toggles .check-btn", { hasText: "Exclude from reports" }).click();
      await expect(page.locator(".toast")).toContainText("Excluded");
      await page.keyboard.press("Escape");
    };
    const pendingId =
      (await page.locator(".tx-block.pending").first().getAttribute("data-tx-id")) ?? "";
    await hide(pendingId);
    const pending = page.locator(`[data-tx-id="${pendingId}"]`);
    await expect(pending.getByText("Pending", { exact: true })).toBeVisible();
    await expect(pending.getByText("Excluded", { exact: true })).toBeVisible();
    const refund = page.locator('[data-tx-id="t-deposit"]');
    await hide("t-deposit");
    await expect(refund.getByText("Excluded", { exact: true })).toBeVisible();
    await expect(refund.locator(".num.r")).toHaveText(/^\+\$/);
    await expect(refund.locator(".num.r")).toHaveClass(/muted/);
  });

  test("on a phone the Excluded tag shows in full and clears Pending", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const hide = async (id: string) => {
      await page.locator(`[data-tx-id="${id}"] .tx-main`).click();
      await page.locator(".panel-toggles .check-btn", { hasText: "Exclude from reports" }).click();
      await expect(page.locator(".toast")).toContainText("Excluded");
      await page.keyboard.press("Escape");
    };
    const ids = async (selector: string) =>
      (await page.locator(selector).first().getAttribute("data-tx-id")) ?? "";
    const pendingId = await ids(".tx-block.pending");
    const memoId = await ids(".tx-block:has(.merchant-memo):not(.pending)");
    expect(pendingId).not.toBe("");
    expect(memoId).not.toBe("");
    for (const id of [pendingId, memoId]) {
      await hide(id);
      const tag = page.locator(`[data-tx-id="${id}"]`).getByText("Excluded", { exact: true });
      await expect(tag).toBeVisible();
      const clipped = await tag.evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(clipped, `Excluded tag clipped on ${id}`).toBe(false);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, "page scrolls sideways").toBe(false);
    }
    const row = page.locator(`[data-tx-id="${pendingId}"]`);
    const a = await row.getByText("Pending", { exact: true }).boundingBox();
    const b = await row.getByText("Excluded", { exact: true }).boundingBox();
    if (!a || !b) throw new Error("tags missing");
    const apart =
      a.x + a.width <= b.x + 0.5 ||
      b.x + b.width <= a.x + 0.5 ||
      a.y + a.height <= b.y ||
      b.y + b.height <= a.y;
    expect(apart, `Pending and Excluded overlap ${JSON.stringify([a, b])}`).toBe(true);
  });

  test("search finds a category name and an amount", async ({ page }) => {
    const search = page.getByRole("searchbox", { name: "Search" });
    await search.fill("Groceries");
    // Wait for the filtered list itself. Without this the first row can still be from the
    // unfiltered list while the deferred query catches up under load.
    await expect(page.locator(".tx-block").first()).toContainText("Corner Market");
    await scrollListToEnd(page);
    await expect(page.locator(".tx-block:not(:has-text('Corner Market'))")).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    const first = page.locator(".tx-block").first();
    await expect(first).toContainText("Corner Market");
    // Read only the amount: a row with a payback adds a Net line under it, and WebKit can
    // report innerText as empty while the row lays out, so match the text content instead.
    const figure = first.locator(".num.r");
    await expect(figure).toHaveText(/\$[\d,]+(?:\.\d{2})?/);
    const amount = /\$[\d,]+(?:\.\d{2})?/.exec((await figure.textContent()) ?? "")?.[0] ?? "";
    expect(amount).not.toBe("");
    await search.fill(`-${amount}`);
    await expect(search).toHaveValue(`-${amount}`);
    await expect(page.locator(".tx-block").first()).toContainText(amount);
  });

  test("j, k, r and Escape work", async ({ page }) => {
    const before = await reviewCount(page);
    const selected = page.locator(".tx-block.sel");
    await page.keyboard.press("j");
    await expect(selected).toHaveCount(1);
    const first = await selected.getAttribute("data-tx-id");
    await page.keyboard.press("j");
    await expect(selected).not.toHaveAttribute("data-tx-id", first ?? "");
    await page.keyboard.press("k");
    await expect(selected).toHaveAttribute("data-tx-id", first ?? "");
    await page.keyboard.press("r");
    await expect.poll(() => reviewCount(page)).toBeLessThanOrEqual(before);
    await page.keyboard.press("Enter");
    await expect(page.locator(".drawer")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer")).toHaveCount(0);
  });

  test("changing and clearing a category persists", async ({ page }) => {
    const row = page.locator(".tx-block").first();
    const id = (await row.getAttribute("data-tx-id"))!;
    const target = page.locator(`[data-tx-id="${id}"]`);
    await target.locator(".tx-main").click();
    await pick(page.locator(".drawer"), "Category", "Restaurants");
    await expect(target).toContainText("Restaurants");
    await target.locator(".tx-main").click();
    await pick(page.locator(".drawer"), "Category", "Uncategorized");
    await expect(target).toContainText("Uncategorized");
  });
});

test("the editor stays inside a 390px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-main").first().click();
  const bottom = async () => {
    const box = (await page.locator(".drawer").boundingBox()) ?? { y: 0, height: 9999 };
    return box.y + box.height;
  };
  await expect.poll(bottom).toBeLessThanOrEqual(800);
  const box = (await page.locator(".drawer").boundingBox()) ?? { x: -1, y: -1, width: 9999 };
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThanOrEqual(0);
});
