import type { ChangeBatch } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoChanges } from "../src/fixtureChanges.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
];

const session = (page: Page) => page.locator(".act-session");
const undoSessionButton = (page: Page) => page.getByRole("button", { name: /^Undo session/ });

const undoOf = (id: string, undoes: string, at: string): ChangeBatch => ({
  id,
  at,
  actor: { kind: "user" },
  undoes,
  rows: [
    {
      entity: "transaction",
      entityId: "a1",
      field: "category_id",
      before: "groceries",
      after: "shopping",
      label: "Corner Deli",
    },
  ],
});

test.describe("agent sessions in Activity", () => {
  test("a session's batches sit under one heading with Undo session", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await expect(session(page)).toHaveCount(1);
    await expect(session(page).locator("h3")).toHaveText("Claude");
    await expect(session(page)).toContainText("2 changes");
    await expect(session(page).locator(".act-batch")).toHaveCount(2);
    await expect(undoSessionButton(page)).toHaveCount(1);
    await expect(page.locator(".act-list > .act-batch")).toHaveCount(6);
  });

  test("each batch in a session keeps its own Undo", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const own = session(page).locator(".act-batch").first().getByRole("button", { name: /^Undo/ });
    await expect(own).toHaveText("Undo");
    await own.click();
    await expect(page.locator(".toast")).toContainText("Undid");
    await expect(undoSessionButton(page)).toHaveCount(1);
  });

  test("Undo session reverts every batch and reports rows changed since", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await undoSessionButton(page).click();
    await expect(page.locator(".toast")).toContainText("Undid session, 1 skipped, changed since");
    await expect(session(page).locator(".act-batch.undone")).toHaveCount(2);
    await expect(undoSessionButton(page)).toHaveCount(0);
    await expect(session(page).locator(".act-session-head")).toContainText("Undone");
    await expect(session(page).locator(".act-session-head")).toContainText(
      "1 skipped, changed since",
    );
  });

  test("a single partial undo shows its skipped rows on the batch", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const partial = session(page).locator(".act-batch").nth(1);
    await partial.getByRole("button", { name: /^Undo/ }).click();
    await expect(page.locator(".toast")).toContainText("1 skipped, changed since");
    await expect(partial).toContainText("1 skipped, changed since");
    await expect(partial).toContainText("Undone");
  });

  test("a live Undo session posts to the session route and shows skipped rows", async ({
    page,
  }) => {
    const calls: string[] = [];
    const first = undoOf("u9", "c9", "2026-12-10T08:00:00Z");
    const second = undoOf("u8", "c8", "2026-12-10T08:00:01Z");
    let undone = false;
    const afterUndo = () => [
      second,
      first,
      ...demoChanges().map((b) =>
        b.id === "c9" ? { ...b, undoneBy: "u9" } : b.id === "c8" ? { ...b, undoneBy: "u8" } : b,
      ),
    ];
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) =>
        r.fulfill({ json: { batches: undone ? afterUndo() : demoChanges(), next: null } }),
      "POST /api/changes/sessions/s1/undo": (r) => {
        undone = true;
        calls.push(r.request().url());
        return r.fulfill({
          json: {
            batches: [first, second],
            skipped: [
              { entity: "transaction", entityId: "x1", field: "category_id", before: 1, after: 2 },
              { entity: "transaction", entityId: "x2", field: "category_id", before: 1, after: 2 },
            ],
          },
        });
      },
    });
    await undoSessionButton(page).click();
    await expect(page.locator(".toast")).toContainText("2 skipped, changed since");
    expect(calls).toHaveLength(1);
    await expect(session(page).locator(".act-batch.undone")).toHaveCount(2);
    await expect(page.locator(".act-batch").first()).toContainText("Undo");
  });

  test("a live partial single undo reads skipped from the response", async ({ page }) => {
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) => r.fulfill({ json: { batches: demoChanges(), next: null } }),
      "POST /api/changes/c1/undo": (r) =>
        r.fulfill({
          json: {
            ...undoOf("u1", "c1", "2026-12-10T08:00:00Z"),
            skipped: [
              { entity: "transaction", entityId: "x1", field: "category_id", before: 1, after: 2 },
              { entity: "transaction", entityId: "x2", field: "category_id", before: 1, after: 2 },
            ],
          },
        }),
    });
    await page.locator(".act-batch", { hasText: "Cafe Verde" }).getByRole("button").last().click();
    await expect(page.locator(".toast")).toContainText("2 skipped, changed since");
  });

  test("a session that cannot be undone says nothing changed", async ({ page }) => {
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) => r.fulfill({ json: { batches: demoChanges(), next: null } }),
      "POST /api/changes/sessions/s1/undo": respond(409, { error: "stale", rows: [] }),
    });
    await undoSessionButton(page).click();
    await expect(page.locator(".toast")).toContainText("Nothing was undone");
    await expect(undoSessionButton(page)).toBeVisible();
  });

  test("a session split across two pages joins into one group", async ({ page }) => {
    const all = demoChanges();
    const agent = all.filter((b) => b.sessionId === "s1");
    const [head, tail] = [agent.slice(0, 1), agent.slice(1)];
    // The second page is asked for by hand. The scroll trigger needs a rendered frame, which
    // takes seconds on a loaded machine, and it is covered in activity.e2e.ts.
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, "IntersectionObserver");
    });
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) => {
        const before = new URL(r.request().url()).searchParams.get("before");
        return r.fulfill({
          json: before ? { batches: tail, next: null } : { batches: head, next: "c8" },
        });
      },
    });
    await page.getByRole("button", { name: "More" }).dispatchEvent("click");
    await expect(session(page)).toContainText("2 changes");
    await expect(session(page)).toHaveCount(1);
  });
});

test.describe("connection filter", () => {
  test("filters demo Activity to one connection and clears", async ({ page }) => {
    await openDemo(page, "/settings/activity?connection=conn1");
    await expect(page.locator(".act-filter")).toContainText("Claude");
    await expect(page.locator(".act-batch")).toHaveCount(3);
    await expect(page.locator(".act-batch", { hasText: "Cafe Verde" })).toHaveCount(0);
    await page.getByRole("link", { name: "Clear" }).click();
    await expect(page.locator(".act-batch")).toHaveCount(8);
    await expect(page.locator(".act-filter")).toHaveCount(0);
  });

  test("names a connection that has no changes yet", async ({ page }) => {
    await openDemo(page, "/settings/activity?connection=conn2");
    await expect(page.locator(".act-filter")).toContainText("Atlas");
    await expect(page.getByText("Nothing yet")).toBeVisible();
  });

  test("sends connection to the change log", async ({ page }) => {
    const urls: string[] = [];
    await openLive(page, "/settings/activity?connection=conn1", {
      "GET /api/changes": (r) => {
        urls.push(r.request().url());
        return r.fulfill({ json: { batches: [], next: null } });
      },
    });
    await expect(page.getByText("Nothing yet")).toBeVisible();
    expect(new URL(urls[0] ?? "").searchParams.get("connection")).toBe("conn1");
  });

  test("the filter changes with the link, without a reload", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await expect(page.locator(".act-batch")).toHaveCount(8);
    await page.evaluate(() => {
      window.location.hash = "/settings/activity?connection=conn1";
    });
    await expect(page.locator(".act-batch")).toHaveCount(3);
  });
});

for (const size of SIZES) {
  test.describe(`agent activity layout at ${size.width}`, () => {
    test.use({ viewport: size });

    test("the session group and its buttons fit", async ({ page }) => {
      await openDemo(page, "/settings/activity");
      await expect(session(page)).toBeVisible();
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(fits).toBe(true);
      const box = await undoSessionButton(page).boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
      await undoSessionButton(page).click();
      await expect(session(page).locator(".act-session-head")).toContainText("1 skipped");
      const after = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(after).toBe(true);
    });
  });
}

test.describe("nested session rows on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("show the actor name untruncated and the what line", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await undoSessionButton(page).click();
    await expect(session(page).locator(".act-session-status")).toContainText("1 skipped");
    for (const nested of await session(page).locator(".act-batch").all()) {
      const name = nested.locator(".act-name");
      expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      const what = await nested.locator(".act-obj").boundingBox();
      expect(what?.width).toBeGreaterThan(60);
      const time = await nested.locator(".act-time").boundingBox();
      const chip = await nested.locator(".act-action .act-undone").boundingBox();
      const middle = (box: typeof time) => (box?.y ?? 0) + (box?.height ?? 0) / 2;
      expect(Math.abs(middle(chip) - middle(time))).toBeLessThan(12);
      expect(chip?.x ?? 0).toBeGreaterThan((time?.x ?? 0) + (time?.width ?? 0));
    }
    const status = await session(page).locator(".act-session-status").boundingBox();
    const heading = await session(page).locator("h3").boundingBox();
    expect(status?.y).toBeGreaterThan((heading?.y ?? 0) + (heading?.height ?? 0) - 2);
    const chip = await session(page).locator(".act-session-status .skipped").first().boundingBox();
    expect(chip?.height).toBeLessThan(30);
  });
});
