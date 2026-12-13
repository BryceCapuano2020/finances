import { expect, test } from "@playwright/test";
import { demoSyncs } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const pillOf = (page: import("@playwright/test").Page) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /sync/i });

test("demo connect and reconnect controls are inert and never leave the app", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await openDemo(page, "/settings/connections");
  for (const name of ["Bank or card", "Investments", "Reconnect"]) {
    const button = page.getByRole("button", { name }).first();
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await button.click({ force: true });
  }
  await expect(page).toHaveURL(/settings\/connections/);
  expect(requests.filter((u) => u.includes("link-token"))).toHaveLength(0);
  await expect(page.locator("main")).not.toContainText(/POST \/api/);
  await expect(page.locator("main")).not.toContainText("ITEM_LOGIN_REQUIRED");
  const [a, b] = await Promise.all(
    ["Bank or card", "Investments"].map((n) =>
      page.getByRole("button", { name: n }).evaluate((e) => getComputedStyle(e).backgroundColor),
    ),
  );
  expect(a).toBe(b);
});

test("the page shows one health per bank, with sync age matching the pill", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  await expect(page.getByRole("heading", { name: "Plaid" })).toHaveCount(0);
  const pill = await pillOf(page).innerText();
  const rows = page.locator(".conn-row");
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) await expect(row).toContainText(pill.replace("m", "m"));
  await expect(page.locator("main")).not.toContainText(/min ago|Synced/);
  await expect(rows.nth(1)).toContainText("Reconnect needed");
});

test("rows list the accounts they feed", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  await expect(page.locator(".conn-row").first().locator(".conn-fed")).toHaveText(
    /^\d+ accounts?$/,
  );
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
    "GET /api/plaid/items": respond(200, { items: [] }),
  });
  const pill = pillOf(page);
  await expect(pill).toHaveText("failed");
  await expect(pill).toHaveAttribute("aria-label", "Last sync failed");
  expect((await pill.boundingBox())?.height).toBeLessThanOrEqual(26);
});

test("removing a bank offers Undo instead of a dialog", async ({ page }) => {
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs += 1;
    void d.dismiss();
  });
  await openDemo(page, "/settings/connections");
  const rows = page.locator(".conn-row");
  await rows.first().getByRole("button", { name: "Remove" }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows).toHaveCount(2);
  expect(dialogs).toBe(0);
});

test("with every bank removed the card says so", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  const rows = page.locator(".conn-row");
  await rows.first().getByRole("button", { name: "Remove" }).click();
  await rows.first().getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("No banks")).toBeVisible();
});

test("reconnect disables while the request is in flight", async ({ page }) => {
  let calls = 0;
  await openLive(page, "/settings/connections", {
    "POST /api/plaid/link-token": async (r) => {
      calls += 1;
      await new Promise((res) => setTimeout(res, 300));
      await r.fulfill({ status: 502, contentType: "application/json", body: "{}" });
    },
  });
  const reconnect = page.getByRole("button", { name: "Reconnect" });
  await reconnect.click();
  await reconnect.click({ force: true });
  await reconnect.click({ force: true });
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 5000 });
  expect(calls).toBe(1);
});

test("a failed source keeps its raw error behind Details", async ({ page }) => {
  const failing = {
    ...demoSyncs(),
    snaptrade: {
      source: "snaptrade",
      startedAt: "2030-12-10T07:00:00Z",
      finishedAt: "2030-12-10T07:00:00Z",
      ok: false,
      counts: {},
      error: "raw provider failure text",
    },
  };
  await openLive(page, "/settings/connections", { "GET /api/sync-status": respond(200, failing) });
  const card = page.locator("section", { has: page.getByRole("heading", { name: "SnapTrade" }) });
  await expect(card).toContainText("Failed");
  await expect(card).not.toContainText("raw provider failure text");
  await expect(card).not.toContainText("Synced");
  await card.getByRole("button", { name: "Details" }).click();
  await expect(card).toContainText("raw provider failure text");
});

test("a long institution name stays on one row at 1024 and on a phone", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  for (const width of [1024, 375]) {
    await page.setViewportSize({ width, height: 800 });
    const doc = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(doc).toBeLessThanOrEqual(width);
  }
});
