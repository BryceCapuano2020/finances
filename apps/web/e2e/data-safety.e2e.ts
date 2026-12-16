import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const MERGE = "**/api/categories/*/merge";

const countMerges = async (page: Page) => {
  const posts: string[] = [];
  await page.route(MERGE, (r) => {
    posts.push(r.request().postData() ?? "");
    return r.fulfill({ json: {} });
  });
  return posts;
};

const mergeFromPalette = async (page: Page) => {
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill("merge restaurants into groceries");
  await expect(page.locator(".palette-list .menu-option").first()).toContainText("Merge");
  await input.press("Enter");
  await expect(page.getByText("Merged Restaurants into Groceries")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Search" })).toHaveCount(0);
  await expect(page.getByLabel("Search pages, merchants and actions")).toHaveCount(0);
};

test.describe("category merge commits when its Undo expires", () => {
  const route = "/settings/categories";

  for (const seconds of [1, 6, 11]) {
    test(`Undo at ${seconds}s sends no merge`, async ({ page }) => {
      await openLive(page, route);
      await page.locator("main h1").waitFor();
      const posts = await countMerges(page);
      await mergeFromPalette(page);
      await page.locator(".toast").hover();
      await page.clock.runFor(seconds * 1000);
      await page.getByRole("button", { name: "Undo" }).click();
      await page.clock.runFor(30_000);
      expect(posts).toHaveLength(0);
    });
  }

  test("no Undo sends one merge when the toast expires", async ({ page }) => {
    await openLive(page, route);
    await page.locator("main h1").waitFor();
    const posts = await countMerges(page);
    await mergeFromPalette(page);
    await page.clock.runFor(6000);
    expect(posts).toHaveLength(0);
    await page.clock.runFor(5000);
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toContain("intoId");
    await page.clock.runFor(30_000);
    expect(posts).toHaveLength(1);
  });

  test("a newer toast commits the pending merge once", async ({ page }) => {
    await openLive(page, route);
    await page.locator("main h1").waitFor();
    const posts = await countMerges(page);
    await mergeFromPalette(page);
    await page.keyboard.press("Control+k");
    const input = page.getByLabel("Search pages, merchants and actions");
    await input.fill("hide groceries");
    await expect(page.locator(".palette-list .menu-option").first()).toContainText(
      "Hide Groceries",
    );
    await input.press("Enter");
    await expect.poll(() => posts.length).toBe(1);
    await page.clock.runFor(30_000);
    expect(posts).toHaveLength(1);
  });

  test("leaving the page sends the pending merge", async ({ page }) => {
    await openLive(page, route);
    await page.locator("main h1").waitFor();
    const posts = await countMerges(page);
    await mergeFromPalette(page);
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await expect.poll(() => posts.length).toBe(1);
  });
});

test("a rule from a Venmo charge matches only money out", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.getByRole("searchbox", { name: "Search" }).fill("Riley");
  await expect(page.locator(".tx-main")).toHaveCount(2);
  const charge = page.locator(".tx-main", { hasText: "$18" });
  await charge.click();
  await pick(page.locator(".drawer"), "Category", "Groceries");
  const offer = page.locator(".rule-offer");
  await expect(offer).toContainText("Matches 1");
  await offer.getByRole("button", { name: /Always categorize/ }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("searchbox", { name: "Search" }).fill("Riley");
  const receipt = page.locator(".tx-main", { hasText: "$50" });
  await expect(receipt).not.toContainText("Groceries");
});

test("a received Venmo row gets no rule offer", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.getByRole("searchbox", { name: "Search" }).fill("Dana");
  await expect(page.locator(".tx-main")).toHaveCount(2);
  await page.locator(".tx-main", { hasText: "$40" }).click();
  await pick(page.locator(".drawer"), "Category", "Groceries");
  await expect(page.locator(".toast")).toBeVisible();
  await expect(page.locator(".rule-offer")).toHaveCount(0);
});
