import { expect, test } from "@playwright/test";
import { demoSyncs } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const banks = (page: import("@playwright/test").Page) => page.locator(".brow");

const rowOf = (page: import("@playwright/test").Page, name: string) =>
  page.locator(".brow, .conn-row", { has: page.getByText(name, { exact: true }) });

const pillOf = (page: import("@playwright/test").Page) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /sync/i });

test("demo connect and sign in controls are inert and never leave the app", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await openDemo(page, "/settings/connections");
  for (const name of ["Add bank", "Add investments", "Sign in", "Reconnect"]) {
    const button = page.getByRole("button", { name }).first();
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await button.click({ force: true });
  }
  await expect(page).toHaveURL(/settings\/connections/);
  expect(requests.filter((u) => u.includes("link-token"))).toHaveLength(0);
  await expect(page.locator("main")).not.toContainText(/POST \/api/);
  await expect(page.locator("main")).not.toContainText("ITEM_LOGIN_REQUIRED");
});

test("the page shows one state per bank", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  await expect(page.getByRole("heading", { name: "Plaid" })).toHaveCount(0);
  await expect(banks(page)).toHaveCount(11);
  for (const row of await banks(page).all())
    await expect(row.locator(".chip").first()).toBeVisible();
  await expect(
    rowOf(page, "Example Card Co").getByRole("img", { name: "Sign in needed" }),
  ).toBeVisible();
});

test("rows count the accounts they feed", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  await expect(banks(page).first().locator(".count .v")).toHaveText(/^\d+$/);
});

test("the sidebar pill shows reconnect while a bank needs it and keeps its tint and one line", async ({
  page,
}) => {
  await openDemo(page, "/spending");
  const pill = pillOf(page);
  await expect(pill).toHaveText(/\d+m|now/);
  await expect(pill).toHaveAttribute("aria-label", /reconnect needed/);
  await expect(pill).toHaveAttribute("title", /reconnect needed/);
  const box = await pill.boundingBox();
  expect(box?.height).toBeLessThanOrEqual(26);
  const bg = await pill.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg).not.toBe("rgba(0, 0, 0, 0)");
});

test("a failed sync reads failed on one line without an age", async ({ page }) => {
  const failing = Object.fromEntries(
    Object.entries(demoSyncs()).map(([k, v]) => [k, v ? { ...v, ok: false } : v]),
  );
  await openLive(page, "/spending", {
    "GET /api/sync-status": respond(200, failing),
  });
  const pill = pillOf(page);
  await expect(pill).toHaveText("failed");
  await expect(pill).toHaveAttribute("aria-label", "Last sync failed, 4 accounts stale");
  expect((await pill.boundingBox())?.height).toBeLessThanOrEqual(26);
});

test("removing a bank offers Undo instead of a dialog", async ({ page }) => {
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs += 1;
    void d.dismiss();
  });
  await openDemo(page, "/settings/connections");
  const rows = banks(page);
  await rowOf(page, "Pinecrest Mortgage").getByRole("button", { name: "Remove" }).click();
  await expect(rows).toHaveCount(10);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows).toHaveCount(11);
  expect(dialogs).toBe(0);
});

test("reconnect disables while the request is in flight", async ({ page }) => {
  let calls = 0;
  let release = () => {};
  const held = new Promise<void>((res) => {
    release = res;
  });
  await openLive(page, "/settings/connections", {
    "POST /api/plaid/link-token": async (r) => {
      calls += 1;
      await held;
      await r.fulfill({ status: 502, contentType: "application/json", body: "{}" });
    },
  });
  const reconnect = page.getByRole("button", { name: "Reconnect" });
  await reconnect.click();
  await expect.poll(() => calls).toBe(1);
  await reconnect.click({ force: true });
  await reconnect.click({ force: true });
  release();
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 5000 });
  expect(calls).toBe(1);
});

test("a long institution name stays on one row at 1024 and on a phone", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  for (const width of [1024, 375]) {
    await page.setViewportSize({ width, height: 800 });
    const doc = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(doc).toBeLessThanOrEqual(width);
  }
});

test("a closed account counts toward its source", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  const row = rowOf(page, "Monarch");
  await expect(row).not.toContainText("No accounts");
  await expect(row.locator(".conn-fed")).toHaveText("1 closed");
});

test("every account sits under the connection that feeds it", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  const row = rowOf(page, "Example Brokerage");
  await row.getByRole("button", { name: "Accounts" }).click();
  await expect(row.locator(".px-ar")).toHaveCount(2);
  await expect(row.locator(".px-ar").first()).toContainText("3001");
});
