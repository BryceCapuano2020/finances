import type { ChangeBatch } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoChanges } from "../src/fixtureChanges.ts";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
];

const batch = (page: Page, text: string) => page.locator(".act-batch", { hasText: text });
const undoIn = (page: Page, text: string) =>
  batch(page, text).getByRole("button", { name: /^Undo/ });

const manyBatches = (from: number, count: number): ChangeBatch[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `m${from + i}`,
    at: `2030-11-${String(28 - Math.floor((from + i) / 4)).padStart(2, "0")}T${String(23 - ((from + i) % 4)).padStart(2, "0")}:10:00Z`,
    actor: { kind: "user" },
    rows: [
      {
        entity: "transaction",
        entityId: `x${from + i}`,
        field: "category_id",
        before: "groceries",
        after: "shopping",
        label: `Shop ${from + i}`,
        date: "2030-11-20",
      },
    ],
  }));

test.describe("activity", () => {
  test("lists batches newest first, grouped by day", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await expect(page.locator("main h1")).toHaveText("Activity");
    await expect(page.getByRole("link", { name: "Activity", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.locator(".act-batch")).toHaveCount(8);
    await expect(page.locator(".act-day h2")).toHaveText(["Dec 10", "Dec 9"]);
    await expect(page.locator(".act-day").first().locator(".act-batch")).toHaveCount(5);
    const first = batch(page, "Cafe Verde");
    await expect(first).toContainText("7:41 AM");
    await expect(first).toContainText("You");
    await expect(first.locator(".act-pill.old")).toHaveText("Groceries");
    await expect(first.locator(".act-pill:not(.old)")).toHaveText("Restaurants");
    await expect(batch(page, "Venmo dinner")).toContainText("Uncategorized");
    await expect(batch(page, "Streaming")).toContainText("Claude");
    await expect(batch(page, "Groceries").last()).toContainText("$400");
  });

  test("expanding a batch shows its rows and N more", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const venmo = batch(page, "Venmo dinner");
    await venmo.getByRole("button", { expanded: false }).click();
    await expect(venmo.locator("tbody tr")).toHaveCount(5);
    await expect(venmo.locator("tbody tr").first()).toContainText("Sam Rivera");
    await expect(venmo.locator("tbody tr").first()).toContainText("Category");
    const reach = await venmo.evaluate((li) => {
      const row = li.querySelector(".act-row")?.getBoundingClientRect();
      const undo = li.querySelector(".act-action button")?.getBoundingClientRect();
      return (row?.right ?? 0) >= (undo?.right ?? 1);
    });
    expect(reach).toBe(true);
    await expect(venmo.locator(".act-row")).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await venmo.getByRole("button", { name: "3 more" }).click();
    await expect(venmo.locator("tbody tr")).toHaveCount(8);
    await expect(venmo.getByRole("button", { name: /more/ })).toHaveCount(0);
    await venmo.getByRole("button", { expanded: true }).click();
    await expect(venmo.locator("table")).toHaveCount(0);
  });

  test("Undo marks the batch undone in place and adds no second entry", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await undoIn(page, "Cafe Verde").click();
    await expect(page.locator(".toast")).toContainText("Undid Cafe Verde");
    await expect(page.locator(".act-batch")).toHaveCount(8);
    await expect(batch(page, "Cafe Verde")).toHaveCount(1);
    await expect(page.getByText("Undo Cafe Verde")).toHaveCount(0);
    const original = batch(page, "Cafe Verde");
    await expect(original).toHaveClass(/undone/);
    await expect(original.locator(".act-undone-label")).toHaveAttribute("title", "Undone 3:30 PM");
    await expect(original.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
  });

  test("Redo reapplies an undone change in the same entry", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await undoIn(page, "Cafe Verde").click();
    const entry = batch(page, "Cafe Verde");
    await entry.getByRole("button", { name: "Redo Cafe Verde" }).click();
    await expect(page.locator(".toast")).toContainText("Redid Cafe Verde");
    await expect(batch(page, "Cafe Verde")).toHaveCount(1);
    await expect(entry).not.toHaveClass(/undone/);
    await expect(undoIn(page, "Cafe Verde")).toBeVisible();
    await expect(page.locator(".act-batch")).toHaveCount(8);
  });

  test("a live Redo undoes the undo and keeps one entry", async ({ page }) => {
    const undoOf = (id: string, undoes: string, at: string): ChangeBatch => ({
      id,
      at,
      actor: { kind: "user" },
      undoes,
      rows: [],
    });
    let state: "undone" | "redone" = "undone";
    const posts: string[] = [];
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) =>
        r.fulfill({
          json: {
            batches:
              state === "undone"
                ? [
                    undoOf("u1", "c1", "2030-12-10T08:00:00Z"),
                    ...demoChanges().map((b) => (b.id === "c1" ? { ...b, undoneBy: "u1" } : b)),
                  ]
                : [
                    undoOf("r1", "u1", "2030-12-10T08:05:00Z"),
                    { ...undoOf("u1", "c1", "2030-12-10T08:00:00Z"), undoneBy: "r1" },
                    ...demoChanges(),
                  ],
            next: null,
          },
        }),
      "POST /api/changes/u1/undo": (r) => {
        posts.push("u1");
        state = "redone";
        return r.fulfill({ json: undoOf("r1", "u1", "2030-12-10T08:05:00Z") });
      },
    });
    await expect(batch(page, "Cafe Verde")).toHaveCount(1);
    await batch(page, "Cafe Verde").getByRole("button", { name: "Redo Cafe Verde" }).click();
    await expect(undoIn(page, "Cafe Verde")).toBeVisible();
    await expect(batch(page, "Cafe Verde")).toHaveCount(1);
    expect(posts).toEqual(["u1"]);
  });

  test("an already undone batch reads as undone", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const restored = page.locator(".act-batch.undone");
    await expect(restored).toHaveCount(1);
    await expect(restored).toContainText("Rule Gym Row");
    await expect(restored.locator(".act-undone-label")).toHaveAttribute("title", "Undone 4:13 PM");
  });

  test("batch summaries show the money they moved", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    await expect(batch(page, "Cafe Verde").locator(".act-total .act-amt")).toHaveText("$42");
    await expect(batch(page, "Venmo dinner").locator(".act-total .act-amt")).toHaveText("$283");
    await expect(batch(page, "Streaming").locator(".act-total .act-amt")).toHaveText("$64");
    await expect(batch(page, "Groceries").last().locator(".act-total .act-amt")).toHaveCount(0);
    const rights = await page
      .locator(".act-total .act-amt:visible, .act-line-total .act-amt:visible")
      .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().right)));
    expect(new Set(rights).size).toBe(1);
  });

  test("a sync batch shows counts and no Undo", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const sync = batch(page, "Plaid sync");
    await expect(sync).toContainText("14 added");
    await expect(sync).toContainText("2 updated");
    await expect(sync.getByRole("button", { name: /Undo/ })).toHaveCount(0);
  });

  test("rows show tag names, no internal ids, and only changed fields", async ({ page }) => {
    const edit = (id: string, label: string, rows: Partial<ChangeBatch["rows"][number]>[]) =>
      ({
        id,
        at: "2030-12-10T10:00:00Z",
        actor: { kind: "user" },
        rows: rows.map((r) => ({
          entity: "transaction",
          entityId: id,
          label,
          field: "",
          before: null,
          after: null,
          ...r,
        })),
      }) as ChangeBatch;
    const batches = [
      edit("g1", "Tagged Shop", [{ field: "tag_ids", before: [], after: ["manual:t9"] }]),
      edit("g2", "First Edit", [
        { field: "transaction_id", before: null, after: "g2" },
        { field: "category_override", before: null, after: 0 },
        { field: "notes", before: null, after: "weekly shop" },
      ]),
      edit("g3", "Old Shop", [
        { field: "category_id", before: "cat_7f3c9a1e-deleted", after: "groceries" },
      ]),
    ];
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) => r.fulfill({ json: { batches, next: null } }),
      "GET /api/snapshot": (r) =>
        r.fulfill({ json: { ...demoSnapshot(), tags: [{ id: "manual:t9", name: "trip" }] } }),
    });
    await expect(batch(page, "Tagged Shop")).toContainText("trip");
    await expect(batch(page, "Tagged Shop")).not.toContainText("manual:");
    await expect(batch(page, "First Edit")).toContainText("Notes");
    await expect(batch(page, "First Edit")).not.toContainText("Transaction id");
    await expect(batch(page, "First Edit")).not.toContainText("Category override");
    await expect(batch(page, "Old Shop")).toContainText("Deleted category");
    await expect(batch(page, "Old Shop")).not.toContainText("cat_7f3c9a1e");
  });

  test("a 409 shows that nothing was undone", async ({ page }) => {
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) => r.fulfill({ json: { batches: demoChanges(), next: null } }),
      "POST /api/changes/c1/undo": respond(409, {
        error: "a later change edited the same fields",
        rows: [],
      }),
    });
    await undoIn(page, "Cafe Verde").click();
    await expect(page.locator(".toast")).toContainText("Nothing was undone");
    await expect(page.locator(".act-batch")).toHaveCount(8);
    await expect(undoIn(page, "Cafe Verde")).toBeVisible();
  });

  test("a live undo sends the request and shows the returned batch", async ({ page }) => {
    const made: ChangeBatch = {
      id: "u1",
      at: "2030-12-10T08:00:00Z",
      actor: { kind: "user" },
      undoes: "c1",
      rows: [
        {
          entity: "transaction",
          entityId: "t12",
          field: "category_id",
          before: "restaurants",
          after: "groceries",
          label: "Cafe Verde",
        },
      ],
    };
    let undone = false;
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) =>
        r.fulfill({
          json: {
            batches: undone
              ? [made, ...demoChanges().map((b) => (b.id === "c1" ? { ...b, undoneBy: "u1" } : b))]
              : demoChanges(),
            next: null,
          },
        }),
      "POST /api/changes/c1/undo": (r) => {
        undone = true;
        return r.fulfill({ json: made });
      },
    });
    await undoIn(page, "Cafe Verde").click();
    await expect(page.locator(".act-batch.undone", { hasText: "Cafe Verde" })).toHaveCount(1);
    await expect(batch(page, "Cafe Verde")).toHaveCount(1);
    await expect(page.getByText("Undo Cafe Verde")).toHaveCount(0);
  });

  test("more batches load on click and as the list scrolls", async ({ page }) => {
    const cursors: string[] = [];
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) => {
        const before = new URL(r.request().url()).searchParams.get("before");
        if (before) cursors.push(before);
        return r.fulfill({
          json: before
            ? { batches: manyBatches(30, 5), next: null }
            : { batches: manyBatches(0, 30), next: "30" },
        });
      },
    });
    await expect(page.locator(".act-batch")).toHaveCount(30);
    await page.getByRole("button", { name: "More" }).dispatchEvent("click");
    await expect(page.locator(".act-batch")).toHaveCount(35);
    await expect(page.getByRole("button", { name: "More" })).toHaveCount(0);
    expect(cursors).toEqual(["30"]);
  });
});

for (const size of SIZES) {
  test.describe(`activity layout at ${size.width}`, () => {
    test.use({ viewport: size });

    test("rows and the open detail fit the screen", async ({ page }) => {
      await openDemo(page, "/settings/activity");
      await expect(page.locator(".act-batch")).toHaveCount(8);
      await batch(page, "Venmo dinner").getByRole("button", { expanded: false }).click();
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(fits).toBe(true);
      for (const undo of await page.getByRole("button", { name: /^Undo/ }).all()) {
        const box = await undo.boundingBox();
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
      }
      const table = await batch(page, "Venmo dinner").locator(".act-detail").boundingBox();
      expect((table?.x ?? 0) + (table?.width ?? 0)).toBeLessThanOrEqual(size.width);
    });

    test("count shows once, Undo stays small and the detail never scrolls sideways", async ({
      page,
    }) => {
      await openDemo(page, "/settings/activity");
      const venmo = batch(page, "Venmo dinner");
      await expect(venmo.getByText("8 rows")).toHaveCount(1);
      const undo = await undoIn(page, "Venmo dinner").boundingBox();
      if (size.width > 640) expect(undo?.height).toBeLessThan(40);
      const gap = await page.evaluate(
        () =>
          (document.querySelector(".act-day h2")?.getBoundingClientRect().top ?? 0) -
          (document.querySelector("main h1")?.getBoundingClientRect().bottom ?? 0),
      );
      expect(gap).toBeLessThan(80);
      await venmo.getByRole("button", { expanded: false }).click();
      const detail = venmo.locator(".act-detail");
      expect(await detail.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      if (size.width >= 640) {
        await expect(venmo.locator("thead th")).toHaveText([
          "Date",
          "Item",
          "Amount",
          "Field",
          "Before",
          "After",
        ]);
        await expect(venmo.locator("tbody tr").first().locator("td").nth(2)).toHaveText("$45");
      }
      if (size.width < 640) {
        const line = await venmo.evaluate((li) => {
          const top = (sel: string) => li.querySelector(sel)?.getBoundingClientRect().top ?? -1;
          const name = li.querySelector(".act-name");
          return {
            sameLine: Math.abs(top(".act-obj") - top(".act-line-total .act-amt")) < 4,
            nameCut: name ? name.scrollWidth > name.clientWidth : true,
          };
        });
        expect(line).toEqual({ sameLine: true, nameCut: false });
        const first = venmo.locator(".act-stack li").first();
        await expect(first.locator(".act-stack-head .act-amt")).toHaveText("$45");
        await expect(first).toContainText("Sam Rivera");
        await expect(first.locator(".act-pill.old")).toHaveText("Uncategorized");
        await expect(first.locator(".act-pill:not(.old)")).toHaveText("Restaurants");
      }
    });
  });
}

test("scrolling to the end loads the next page once", async ({ page }) => {
  const cursors: string[] = [];
  await openLive(page, "/settings/activity", {
    "GET /api/changes": (r) => {
      const before = new URL(r.request().url()).searchParams.get("before");
      if (before) cursors.push(before);
      return r.fulfill({
        json: before
          ? { batches: manyBatches(30, 5), next: null }
          : { batches: manyBatches(0, 30), next: "30" },
      });
    },
  });
  await expect(page.locator(".act-batch")).toHaveCount(30);
  await page.getByRole("button", { name: "More" }).scrollIntoViewIfNeeded();
  await expect(page.locator(".act-batch")).toHaveCount(35);
  expect(cursors).toEqual(["30"]);
});
