import { expect, type Page, test } from "@playwright/test";
import { demoChanges } from "../src/fixtureChanges.ts";
import { demoPlaidItems } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const confirm = (page: Page, id: string) =>
  page.locator(`[data-run="${id}"]`).getByRole("button", { name: "Confirm undo" });

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
];

const run = (page: Page, id: string) => page.locator(`[data-run="${id}"]`);
const undoSync = (page: Page, id: string) =>
  run(page, id).getByRole("button", { name: "Undo sync" });

test.describe("sync runs", () => {
  test("a run shows the bank with added, updated and removed counts", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const newest = run(page, "run-a3");
    await expect(newest).toContainText("Example Bank");
    await expect(newest).toContainText("14 added");
    await expect(newest).toContainText("2 updated");
    await expect(newest).toContainText("1 removed");
    await expect(newest).toContainText("17 rows");
    await expect(newest).toContainText("6:05 AM");
  });

  test("Undo sync shows on the newest run of each bank only", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await expect(undoSync(page, "run-a3")).toBeVisible();
    await expect(undoSync(page, "run-b1")).toBeVisible();
    await expect(undoSync(page, "run-m1")).toBeVisible();
    await expect(undoSync(page, "run-a2")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Undo sync" })).toHaveCount(3);
  });

  test("Undo sync marks the run undone and pauses the bank with Resume", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await undoSync(page, "run-a3").click();
    await expect(run(page, "run-a3")).toContainText("Pauses Example Bank until you resume it");
    await confirm(page, "run-a3").click();
    await expect(run(page, "run-a3")).toContainText(/Undone \d+:\d+ [AP]M/);
    await expect(undoSync(page, "run-a3")).toHaveCount(0);
    await expect(undoSync(page, "run-a2")).toBeVisible();
    const paused = page.locator("[data-paused='item1']");
    await expect(paused).toContainText("Example Bank");
    await expect(paused).toContainText("Paused");
    await paused.getByRole("button", { name: "Resume" }).click();
    await expect(page.locator("[data-paused='item1']")).toHaveCount(0);
  });

  test("a bank paused earlier shows Resume too", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await expect(page.locator("[data-paused='item8']")).toContainText("Orchard IRA");
  });

  test("no dashes, cost or emoji in the run rows", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const text = await run(page, "run-a3").innerText();
    expect(text).not.toMatch(/cost|—|–|\p{Extended_Pictographic}/iu);
  });
});

test.describe("live", () => {
  test("Undo sync posts to the run route, never the batch route", async ({ page }) => {
    const calls: string[] = [];
    let undone = false;
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) =>
        r.fulfill({
          json: {
            batches: demoChanges().map((b) =>
              undone && b.sessionId === "run-a3" ? { ...b, undoneBy: "u1" } : b,
            ),
            next: null,
          },
        }),
      "GET /api/plaid/items": (r) =>
        r.fulfill({
          json: {
            items: demoPlaidItems().map((i) =>
              i.itemId === "item1" && undone ? { ...i, status: "paused" } : i,
            ),
          },
        }),
      "GET /api/plaid/runs/run-a3/undo": (r) => r.fulfill({ json: { ok: true } }),
      "POST /api/plaid/runs/run-a3/undo": (r) => {
        calls.push("run-undo");
        undone = true;
        return r.fulfill({ json: { ok: true, skipped: [] } });
      },
    });
    page.on("request", (r) => {
      if (r.method() === "POST" && /\/api\/changes\//.test(r.url())) calls.push("batch-undo");
    });
    await undoSync(page, "run-a3").click();
    await confirm(page, "run-a3").click();
    await expect(page.locator("[data-paused='item1']")).toBeVisible();
    expect(calls).toEqual(["run-undo"]);
  });

  test("Resume posts to the item route", async ({ page }) => {
    let resumed = false;
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) => r.fulfill({ json: { batches: demoChanges(), next: null } }),
      "POST /api/plaid/items/item8/resume": (r) => {
        resumed = true;
        return r.fulfill({ json: { ok: true } });
      },
    });
    await page.locator("[data-paused='item8']").getByRole("button", { name: "Resume" }).click();
    await expect.poll(() => resumed).toBe(true);
  });

  test("a refused undo says so and keeps the run", async ({ page }) => {
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) => r.fulfill({ json: { batches: demoChanges(), next: null } }),
      "GET /api/plaid/runs/run-a3/undo": (r) =>
        r.fulfill({ status: 409, json: { error: "A sync is running" } }),
    });
    await undoSync(page, "run-a3").click();
    await expect(page.getByText("A sync is running")).toBeVisible();
    await expect(undoSync(page, "run-a3")).toBeVisible();
  });
});

for (const size of SIZES) {
  test.describe(`layout at ${size.width}`, () => {
    test.use({ viewport: size });

    test("run rows and Undo sync fit", async ({ page }) => {
      await openDemo(page, "/settings/activity");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      const box = await undoSync(page, "run-a3").boundingBox();
      expect(box && box.x + box.width <= size.width).toBe(true);
    });
  });
}

test("a link made again after Undo has its own Undo", async ({ page }) => {
  const link = (id: string, at: string, over = {}) => ({
    id,
    at,
    actor: { kind: "sync", source: "plaid" },
    connectionId: "item1",
    sessionId: "link:item1",
    rows: [],
    counts: { added: 2, updated: 0, removed: 0 },
    ...over,
  });
  await openLive(page, "/settings/activity", {
    "GET /api/changes": (r) =>
      r.fulfill({
        json: {
          batches: [
            link("again", "2030-12-10T10:00:00Z"),
            {
              id: "u",
              at: "2030-12-10T09:00:00Z",
              actor: { kind: "user" },
              undoes: "old",
              rows: [],
            },
            link("old", "2030-12-10T08:00:00Z", { undoneBy: "u" }),
          ],
          next: null,
        },
      }),
  });
  const runs = page.locator("li.act-run[data-run='link:item1']");
  await expect(runs).toHaveCount(2);
  await expect(runs.first().getByRole("button", { name: /^Undo linking/ })).toBeVisible();
  await expect(runs.nth(1)).toContainText("Undone");
  await expect(runs.nth(1).getByRole("button", { name: /^Undo linking/ })).toHaveCount(0);
});
