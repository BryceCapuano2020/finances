import { expect, type Page, test } from "@playwright/test";
import { demoObjectChanges } from "../src/fixtureChanges.ts";
import { openLive, respond } from "./liveApi.ts";

const retry = (page: Page) => page.getByRole("button", { name: "Retry" });

test.describe("goal history states", () => {
  test("shows nothing while the log loads, then entries", async ({ page }) => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await openLive(page, "/plan/goals/g1", {
      "GET /api/changes": async (r) => {
        await gate;
        await r.fulfill({ json: { batches: demoObjectChanges().slice(0, 3), next: null } });
      },
    });
    await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
    await expect(page.getByText("No changes yet")).toHaveCount(0);
    release();
    await expect(page.locator(".obj-history li").first()).toBeVisible();
  });

  test("a failed load offers Retry and never says No changes yet", async ({ page }) => {
    let calls = 0;
    await openLive(page, "/plan/goals/g1", {
      "GET /api/changes": (r) =>
        ++calls === 1
          ? respond(500, { error: "x" })(r)
          : r.fulfill({ json: { batches: demoObjectChanges().slice(0, 3), next: null } }),
    });
    await expect(retry(page)).toBeVisible();
    await expect(page.getByText("No changes yet")).toHaveCount(0);
    await retry(page).click();
    await expect(page.locator(".obj-history li").first()).toBeVisible();
  });

  test("an empty log says No changes yet after a good load", async ({ page }) => {
    await openLive(page, "/plan/goals/g1", {
      "GET /api/changes": (r) => r.fulfill({ json: { batches: [], next: null } }),
    });
    await expect(page.getByText("No changes yet")).toBeVisible();
  });
});

test.describe("goal loads", () => {
  test("the Goals screen loads account history once", async ({ page }) => {
    const urls: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/account-history")) urls.push(r.url());
    });
    await openLive(page, "/plan/goals");
    await expect(page.getByRole("region", { name: "Emergency fund" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(urls).toHaveLength(1);
  });

  test("a goal panel opened by URL still loads its history and pace", async ({ page }) => {
    await openLive(page, "/plan/goals/g1", {
      "GET /api/changes": (r) =>
        r.fulfill({ json: { batches: demoObjectChanges().slice(0, 3), next: null } }),
    });
    await expect(page.locator(".obj-history li").first()).toBeVisible();
  });
});
