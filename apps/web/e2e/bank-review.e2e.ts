import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const bank = (page: Page, name: string) =>
  page.locator(".brow", { has: page.getByText(name, { exact: true }) });
const reviewLink = (page: Page, nav: string) =>
  page.getByRole("navigation", { name: nav }).getByRole("link", { name: /^Review/ });

const LABELS_BANNED = /\bledger\b|\byour\b|·|[–—]|\s-\s/i;
const CONNECTIONS = "/settings/connections";

test.describe("waiting banks in Connections", () => {
  test("each waiting bank shows the button that fits", async ({ page }) => {
    await openDemo(page, CONNECTIONS);
    await expect(bank(page, "Harbor Card").getByRole("button", { name: "Review" })).toBeVisible();
    await expect(
      bank(page, "Harbor Card").getByRole("img", { name: "Needs review" }),
    ).toBeVisible();
    await expect(
      bank(page, "Summit Credit Union").getByRole("button", { name: "Finish linking" }),
    ).toBeVisible();
    await expect(
      bank(page, "Cedar Credit Union").getByRole("button", { name: "Review" }),
    ).toHaveCount(0);
  });

  test("Review opens the link review and Discard returns to Connections without the bank", async ({
    page,
  }) => {
    await openDemo(page, CONNECTIONS);
    await bank(page, "Harbor Card").getByRole("button", { name: "Review" }).click();
    await expect(page).toHaveURL(/connections\/review\?item=item5$/);
    await expect(page.locator(".px-acct")).toHaveCount(3);
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByRole("button", { name: "Confirm discard" }).click();
    await expect(page.getByRole("heading", { name: "Link discarded" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Connections" }).click();
    await expect(page).toHaveURL(/#\/settings\/connections$/);
    await expect(bank(page, "Harbor Card")).toHaveCount(0);
    await expect(bank(page, "Summit Credit Union")).toBeVisible();
  });

  test("Finish linking completes the link and the bank stops waiting", async ({ page }) => {
    await openDemo(page, CONNECTIONS);
    await bank(page, "Summit Credit Union").getByRole("button", { name: "Finish linking" }).click();
    await expect(page.getByRole("heading", { name: "Linking stopped" })).toBeVisible();
    await page.getByRole("button", { name: "Finish linking" }).click();
    await expect(page.getByRole("heading", { name: "Summit Credit Union linked" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Connections" }).click();
    await expect(
      bank(page, "Summit Credit Union").getByRole("button", { name: "Finish linking" }),
    ).toHaveCount(0);
    await expect(bank(page, "Harbor Card")).toBeVisible();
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
    await goTo(page, CONNECTIONS);
    const connections = await page.locator("main").innerText();
    expect(connections).not.toMatch(LABELS_BANNED);
    await expect(page.getByRole("img", { name: "Loading history" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Needs review" })).toBeVisible();
  });
});

const queueEmpty = () => ({ ...demoSnapshot(), transactions: [] });

test.describe("Review never shows banks", () => {
  test("no bank section and no dot with a waiting bank and an empty queue", async ({ page }) => {
    await openLive(page, "/review", {
      "GET /api/snapshot": (r) => r.fulfill({ json: queueEmpty() }),
    });
    await expect(page.locator(".rv-done")).toBeVisible();
    await expect(page.getByRole("region", { name: "Banks" })).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("Harbor Card");
    await expect(reviewLink(page, "Main").locator(".room-dot")).toHaveCount(0);
  });

  test("no bank section in the demo Review either", async ({ page }) => {
    await openDemo(page, "/review");
    await expect(page.getByRole("region", { name: "Banks" })).toHaveCount(0);
  });
});
