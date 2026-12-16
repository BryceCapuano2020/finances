import { expect, type Page, test } from "@playwright/test";
import { demoPlaidItems, demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const banks = (page: Page) => page.getByRole("region", { name: "Banks" });
const bank = (page: Page, name: string) => banks(page).locator(".rv-bank", { hasText: name });
const reviewLink = (page: Page, nav: string) =>
  page.getByRole("navigation", { name: nav }).getByRole("link", { name: /^Review/ });

const LABELS_BANNED = /\bledger\b|\byour\b|·|[–—]|\s-\s/i;

test.describe("waiting banks in Review", () => {
  test("lists each waiting bank with the button that fits", async ({ page }) => {
    await openDemo(page, "/review");
    await expect(banks(page).getByRole("heading", { name: "Banks" })).toBeVisible();
    await expect(banks(page).locator(".rv-bank")).toHaveCount(2);
    await expect(bank(page, "Harbor Card").getByRole("button", { name: "Review" })).toBeVisible();
    await expect(
      bank(page, "Harbor Card").getByRole("img", { name: "Needs review" }),
    ).toBeVisible();
    await expect(
      bank(page, "Summit Credit Union").getByRole("button", { name: "Finish linking" }),
    ).toBeVisible();
    await expect(banks(page)).not.toContainText("Cedar Credit Union");
  });

  test("Tab from the Review heading reaches the bank button before the card", async ({ page }) => {
    await openDemo(page, "/review");
    await page.getByRole("heading", { name: "Review", level: 1 }).focus();
    await page.keyboard.press("Tab");
    await expect(bank(page, "Harbor Card").getByRole("button")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/review\?item=item5&from=review/);
    await expect(page.locator("main h1")).toHaveText("Harbor Card");
  });

  test("Review opens the link review and Discard returns to Review without the bank", async ({
    page,
  }) => {
    await openDemo(page, "/review");
    await bank(page, "Harbor Card").getByRole("button", { name: "Review" }).click();
    await expect(page.locator(".px-acct")).toHaveCount(3);
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.getByRole("heading", { name: "Link discarded" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Review" }).click();
    await expect(page).toHaveURL(/#\/review$/);
    await expect(bank(page, "Harbor Card")).toHaveCount(0);
    await expect(bank(page, "Summit Credit Union")).toBeVisible();
  });

  test("Finish linking leaves Banks with no reload when the link finishes", async ({ page }) => {
    await openDemo(page, "/review");
    await bank(page, "Summit Credit Union").getByRole("button", { name: "Finish linking" }).click();
    await expect(page.getByRole("heading", { name: "Linking stopped" })).toBeVisible();
    await page.getByRole("button", { name: "Finish linking" }).click();
    await expect(page.getByRole("heading", { name: "Summit Credit Union linked" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Review" }).click();
    await expect(bank(page, "Summit Credit Union")).toHaveCount(0);
    await expect(bank(page, "Harbor Card")).toBeVisible();
  });

  test("Back to Connections stays the link when the review did not start in Review", async ({
    page,
  }) => {
    await openDemo(page, "/settings/connections/review?item=item5");
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.getByRole("link", { name: "Back to Connections" })).toBeVisible();
  });

  test("the link review and Connections use only the agreed words", async ({ page }) => {
    await openDemo(page, "/settings/connections/review?item=item5");
    await page.locator(".px-acct").first().getByText("Rows").click();
    await page.getByText("Details").first().click();
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(LABELS_BANNED);
    await expect(page.getByText(/accounts? found/)).toHaveCount(0);
    for (const word of ["Matched", "Likely", "Only in Ingot", "Only at bank", "Added", "Agrees"])
      expect(text).toContain(word);
    await goTo(page, "/settings/connections");
    const connections = await page.locator("main").innerText();
    expect(connections).not.toMatch(LABELS_BANNED);
    await expect(page.getByRole("img", { name: "Loading history" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Needs review" })).toBeVisible();
  });
});

const queueEmpty = () => ({ ...demoSnapshot(), transactions: [] });

test.describe("the Review dot", () => {
  test("lights for a waiting bank with nothing in the queue and goes out without one", async ({
    page,
  }) => {
    await openLive(page, "/review", {
      "GET /api/snapshot": (r) => r.fulfill({ json: queueEmpty() }),
    });
    await expect(page.locator(".rv-done")).toBeVisible();
    await expect(banks(page)).toBeVisible();
    await expect(reviewLink(page, "Main").locator(".room-dot")).toBeVisible();
  });

  test("stays dark when every bank is live and the queue is empty", async ({ page }) => {
    const items = demoPlaidItems().map((i) => ({ ...i, status: "live" }));
    await openLive(page, "/review", {
      "GET /api/snapshot": (r) => r.fulfill({ json: queueEmpty() }),
      "GET /api/plaid/items": (r) => r.fulfill({ json: { items } }),
    });
    await expect(page.locator(".rv-done")).toBeVisible();
    await expect(banks(page)).toHaveCount(0);
    await expect(reviewLink(page, "Main").locator(".room-dot")).toHaveCount(0);
  });
});

for (const [name, viewport] of [
  ["1440", { width: 1440, height: 900 }],
  ["390", { width: 390, height: 844 }],
] as const) {
  test.describe(`layout at ${name}`, () => {
    test.use({ viewport });

    test("a long bank name fits and the button is at least 44px tall", async ({ page }) => {
      const long = "The Extraordinarily Long Named Credit Union of the Northern Valley";
      const items = demoPlaidItems().map((i) =>
        i.itemId === "item5" ? { ...i, institutionName: long } : i,
      );
      await openLive(page, "/review", {
        "GET /api/plaid/items": (r) => r.fulfill({ json: { items } }),
      });
      await expect(banks(page)).toBeVisible();
      const row = bank(page, "The Extraordinarily");
      const button = row.getByRole("button");
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      const rowBox = await row.boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
        (rowBox?.x ?? 0) + (rowBox?.width ?? 0) + 1,
      );
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test("changing to Review with Banks makes no new request", async ({ page }) => {
      await openDemo(page, "/spending");
      const started = await page.evaluate(() => performance.now());
      await goTo(page, "/review");
      await expect(banks(page)).toBeVisible();
      const took = await page.evaluate((from) => performance.now() - from, started);
      expect(took).toBeLessThan(2_000);
    });
  });
}
