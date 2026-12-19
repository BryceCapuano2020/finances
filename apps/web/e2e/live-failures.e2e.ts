import { expect, test } from "@playwright/test";
import { demoSavedFilters, demoSyncs } from "../src/fixtures.ts";
import { pick } from "./helpers.ts";
import { openLive, respond, serve } from "./liveApi.ts";

const requestsTo = (page: import("@playwright/test").Page, method: string, part: string) => {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.method() === method && r.url().includes(part)) seen.push(r.url());
  });
  return seen;
};

test("a failed latest sync shows as failed in the sync pill", async ({ page }) => {
  const failing = Object.fromEntries(
    Object.entries(demoSyncs()).map(([k, v]) => [k, v ? { ...v, ok: false } : v]),
  );
  await openLive(page, "/spending", { "GET /api/sync-status": respond(200, failing) });
  const pill = page.getByRole("navigation", { name: "Main" }).getByRole("link", {
    name: /Last sync failed/,
  });
  await expect(pill).toHaveText("failed");
});

test("a hanging API times out and Retry loads again", async ({ page }) => {
  let hang = true;
  await openLive(page, "/spending", {
    "GET /api/snapshot": (r) => (hang ? undefined : serve(r)),
  });
  await page.clock.fastForward(30_000);
  await expect(page.getByRole("heading", { name: "Can't load" })).toBeVisible();
  hang = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator("main h1")).toBeVisible();
});

test("a failing saved-filters endpoint does not lock out the app", async ({ page }) => {
  await openLive(page, "/spending", {
    "GET /api/saved-filters": respond(500, { error: "boom" }),
    "GET /api/plaid/items": respond(500, { error: "boom" }),
  });
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Can't load" })).toHaveCount(0);
});

test("a slow saved-filters request does not block the first screen, and its chips arrive later", async ({
  page,
}) => {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await openLive(page, "/spending/transactions", {
    "GET /api/saved-filters": async (r) => {
      await gate;
      await serve(r);
    },
  });
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.getByRole("button", { name: "Big charges", exact: true })).toHaveCount(0);
  release();
  await expect(page.getByRole("button", { name: "Big charges", exact: true })).toBeVisible();
});

test("overlapping saved-filters reads: the newest answer wins even when an older one lands first", async ({
  page,
}) => {
  const older = demoSavedFilters();
  const newer = [...older, { id: "sf2", name: "Fresh chip", query: { minCents: 1 } }];
  const gates: Array<() => void> = [];
  const held = (list: unknown) => async (r: import("@playwright/test").Route) => {
    await new Promise<void>((resolve) => gates.push(resolve));
    await r.fulfill({ contentType: "application/json", body: JSON.stringify(list) });
  };
  let calls = 0;
  await openLive(page, "/settings/categories", {
    "GET /api/saved-filters": (r) => (calls++ === 0 ? held(older)(r) : held(newer)(r)),
    "POST /api/categories": respond(200, { id: "c1" }),
  });
  await expect(page.locator("main h1")).toBeVisible();
  await page.getByRole("button", { name: "Add category" }).click();
  await page.getByLabel("Name").fill("Gifts");
  await page.getByLabel("Group").fill("Fun");
  await page.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => gates.length).toBe(2);
  gates[0]?.();
  await expect.poll(() => calls).toBe(2);
  gates[1]?.();
  await page.evaluate(() => {
    window.location.hash = "#/spending/transactions";
  });
  await expect(page.getByRole("button", { name: "Fresh chip", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Big charges", exact: true })).toBeVisible();
});

test("a 403 reloads once then reports expired access", async ({ page }) => {
  const loads = requestsTo(page, "GET", "/api/snapshot");
  await openLive(page, "/spending", { "GET /api/snapshot": respond(403, "Forbidden") });
  await expect(page.getByRole("heading", { name: "Can't load" })).toBeVisible();
  await page.getByText("Details").click();
  await expect(page.getByText("Access expired")).toBeVisible();
  expect(loads).toHaveLength(2);
});

test("an HTML login page reports expired access, not a parse error", async ({ page }) => {
  await openLive(page, "/spending", {
    "GET /api/snapshot": (r) =>
      r.fulfill({ status: 200, contentType: "text/html", body: "<html>Sign in</html>" }),
  });
  await expect(page.getByRole("heading", { name: "Can't load" })).toBeVisible();
  await page.getByText("Details").click();
  await expect(page.getByText("Access expired")).toBeVisible();
});

test("double-clicking Save on a new category posts once and never patches a local id", async ({
  page,
}) => {
  const posts = requestsTo(page, "POST", "/api/categories");
  const patches = requestsTo(page, "PATCH", "/api/categories");
  await openLive(page, "/settings/categories", {
    "POST /api/categories": respond(200, { id: "c1" }),
  });
  await page.getByRole("button", { name: "Add category" }).click();
  await page.getByLabel("Name").fill("Gifts");
  await page.getByLabel("Group").fill("Fun");
  await page.getByRole("button", { name: "Save" }).dblclick();
  await expect.poll(() => posts.length).toBe(1);
  expect(patches).toHaveLength(0);
});

test("double-clicking Always categorize creates one rule", async ({ page }) => {
  const posts = requestsTo(page, "POST", "/api/rules");
  const created = () => posts.filter((u) => u.endsWith("/api/rules"));
  await openLive(page, "/spending/transactions", {
    "POST /api/rules": respond(200, { id: "r1", criteria: {}, actions: {} }),
    "POST /api/rules/apply": respond(200, { before: [], after: [] }),
  });
  await page.getByRole("searchbox", { name: "Search" }).fill("Metro");
  await page.locator(".tx-main").first().click();
  await pick(page.locator(".drawer"), "Category", "Public transit");
  await page.getByRole("button", { name: /Always categorize Metro Transit/ }).dblclick();
  await expect.poll(() => created().length).toBe(1);
  await page.waitForTimeout(300);
  expect(created()).toHaveLength(1);
});
