import type { ChangeBatch } from "@finances/core";
import { expect, type Locator, type Page, type Route, test } from "@playwright/test";
import { demoPlaidItems } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 375, height: 812 },
];

const RUNS = [
  { kind: "a sync run", id: "run-a3", item: "item1" },
  { kind: "a first link", id: "link:item1", item: "item1" },
  { kind: "an account match", id: "link:item1:held:m1", item: "item1" },
];

const BLOCKED = {
  error: "Edited after the link: 5 edits. Undo those edits first",
  edits: 5,
  droppable: false,
  blockers: [
    { type: "transaction", id: "t-old", name: "Corner Deli", date: "2030-11-04" },
    { type: "rule", id: "rule1", name: "Rule Coffee", date: "" },
    { type: "bill", id: "bill1", name: "Bill Rent", date: "" },
  ],
  more: 1,
};

const asks = (edits: number) => ({
  error: `Edited after the sync: ${edits} edits. Undo those edits first`,
  edits,
  droppable: true,
});

const batch = (id: string, item: string): ChangeBatch => ({
  id: `batch-${id}`,
  at: "2030-12-10T09:05:00Z",
  actor: { kind: "sync", source: "plaid" },
  connectionId: item,
  sessionId: id,
  rows: [],
  counts: { added: 12, updated: 0, removed: 0 },
});

type Answer = [number, unknown];

const open = async (page: Page, answers: Answer[], run = RUNS[0] as (typeof RUNS)[number]) => {
  const sent: unknown[] = [];
  let undone = false;
  await openLive(page, "/settings/activity", {
    "GET /api/changes": (r: Route) =>
      r.fulfill({
        json: {
          batches: [{ ...batch(run.id, run.item), ...(undone && { undoneBy: "u1" }) }],
          next: null,
        },
      }),
    "GET /api/plaid/items": (r: Route) => r.fulfill({ json: { items: demoPlaidItems() } }),
    [`POST /api/plaid/runs/${encodeURIComponent(run.id)}/undo`]: (r: Route) => answer(r),
    [`POST /api/plaid/runs/${run.id}/undo`]: (r: Route) => answer(r),
    [`GET /api/plaid/runs/${run.id}/undo`]: (r: Route) => answer(r),
  });
  const answer = (r: Route) => {
    sent.push(r.request().postDataJSON());
    const [status, json] = answers.shift() ?? [500, {}];
    if (status === 200) undone = true;
    return r.fulfill({ status, json });
  };
  const row = page.locator(`[data-run="${run.id}"]`);
  return {
    sent,
    row,
    undo: row.getByRole("button", { name: /^Undo (sync|linking) / }),
    confirm: row.getByRole("button", { name: "Confirm undo" }),
    cancel: row.getByRole("button", { name: "Cancel" }),
  };
};

const openTwo = async (page: Page) => {
  const sent: unknown[] = [];
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  let undone = false;
  let extra: ChangeBatch[] = [];
  const mine = () => ({ ...batch("run-a3", "item1"), ...(undone && { undoneBy: "u1" }) });
  const edit: ChangeBatch = {
    id: "edit",
    at: "2030-12-10T09:00:00Z",
    actor: { kind: "user" },
    rows: [
      {
        entity: "transaction",
        entityId: "t1",
        field: "category_id",
        before: "shopping",
        after: "groceries",
        label: "Corner Deli",
        date: "2030-12-01",
        amountCents: -1_200,
      },
    ],
  };
  await openLive(page, "/settings/activity", {
    "GET /api/changes": (r: Route) =>
      r.fulfill({
        json: { batches: [...extra, mine(), batch("run-b1", "item2"), edit], next: null },
      }),
    "GET /api/plaid/items": (r: Route) => r.fulfill({ json: { items: demoPlaidItems() } }),
    "POST /api/changes/edit/undo": (r: Route) =>
      r.fulfill({ json: { ...edit, id: "u2", undoes: "edit", rows: [], skipped: [] } }),
    "GET /api/plaid/runs/run-a3/undo": (r: Route) => r.fulfill({ status: 409, json: asks(3) }),
    "GET /api/plaid/runs/run-a4/undo": (r: Route) => r.fulfill({ json: { ok: true } }),
    "POST /api/plaid/runs/run-a4/undo": (r: Route) => {
      extra = [];
      return r.fulfill({ json: { ok: true } });
    },
    "POST /api/plaid/runs/run-a3/undo": async (r: Route) => {
      sent.push(r.request().postDataJSON());
      await held;
      undone = true;
      return r.fulfill({ json: { ok: true, dropped: 3 } });
    },
  });
  const row = page.locator('[data-run="run-a3"]');
  return {
    sent,
    row,
    release,
    newer: () => {
      extra = [{ ...batch("run-a4", "item1"), at: "2030-12-10T10:00:00Z" }];
    },
    newest: page.locator('[data-run="run-a4"]'),
    other: page.locator('[data-run="run-b1"]').getByRole("button", { name: "Undo sync" }),
    undo: row.getByRole("button", { name: "Undo sync" }),
    confirm: row.getByRole("button", { name: "Confirm undo" }),
    cancel: row.getByRole("button", { name: "Cancel" }),
  };
};

export const defineConfirmUndoTests = () => {
  for (const run of RUNS) {
    test(`a new press after a refusal asks again for ${run.kind}`, async ({ page }) => {
      const ui = await open(
        page,
        [
          [409, BLOCKED],
          [200, { ok: true }],
          [200, { ok: true }],
        ],
        run,
      );
      await ui.undo.click();
      await expect(ui.row).toContainText("Undo first");
      await ui.undo.click();
      await expect(ui.row).not.toContainText("Undo first");
      await ui.confirm.click();
      await expect(ui.row).toContainText("Undone");
      expect(ui.sent).toEqual([null, null, {}]);
    });

    test(`a failed read drops the old refusal for ${run.kind}`, async ({ page }) => {
      const ui = await open(
        page,
        [
          [409, BLOCKED],
          [409, { error: "A sync is running" }],
        ],
        run,
      );
      await ui.undo.click();
      await expect(ui.row).toContainText("Undo first");
      await ui.undo.click();
      await expect(page.getByText("A sync is running")).toBeVisible();
      await expect(ui.row).not.toContainText("Undo first");
    });
  }

  for (const size of SIZES) {
    test.describe(`a bank sync at ${size.width}`, () => {
      test.use({ viewport: size });

      test("says it pauses the bank and sends nothing until confirmed", async ({ page }) => {
        const ui = await open(page, [
          [200, { ok: true }],
          [200, { ok: true }],
          [200, { ok: true }],
        ]);
        await ui.undo.click();
        const says = ui.row.getByRole("status");
        await expect(says).toHaveText("Pauses Example Bank until you resume it");
        await expect(ui.row.getByRole("button")).toHaveText(["Cancel", "Confirm undo"]);
        await expect(ui.cancel).toBeFocused();
        await ui.cancel.click();
        await expect(says).toHaveCount(0);
        expect(ui.sent).toEqual([null]);
        await ui.undo.click();
        await ui.confirm.click();
        await expect(ui.row).toContainText("Undone");
        expect(ui.sent).toEqual([null, null, {}]);
      });

      test("says the pause and the lost edits in one question", async ({ page }) => {
        const ui = await open(page, [
          [409, asks(2)],
          [200, { ok: true, dropped: 2 }],
        ]);
        await ui.undo.click();
        await expect(ui.row.getByRole("status")).toHaveText(
          "Pauses Example Bank until you resume it. 2 edits would be lost",
        );
        await ui.confirm.click();
        await expect(ui.row).toContainText("Undone");
        expect(ui.sent).toEqual([null, { dropEdits: 2 }]);
      });
    });
  }

  for (const size of SIZES) {
    test.describe(`confirm undo at ${size.width}`, () => {
      test.use({ viewport: size });

      for (const run of RUNS)
        test(`asks in the row and undoes ${run.kind}`, async ({ page }) => {
          const ui = await open(
            page,
            [
              [409, asks(3)],
              [200, { ok: true, dropped: 3 }],
            ],
            run,
          );
          await ui.undo.click();
          const does = run.id === "run-a3" ? "Pauses Example Bank until you resume it" : null;
          await expect(ui.row.getByRole("status")).toHaveText(
            `${does ?? "Removes accounts from Example Bank"}. 3 edits would be lost`,
          );
          await expect(ui.undo).toHaveCount(0);
          await expect(ui.row.getByRole("button")).toHaveText(["Cancel", "Confirm undo"]);
          await expect(ui.cancel).toBeFocused();
          await expect(page.getByRole("dialog")).toHaveCount(0);
          await ui.confirm.click();
          await expect(ui.row).toContainText("Undone");
          await expect(
            page.getByRole("status").filter({ hasText: "dropped 3 edits" }),
          ).toBeVisible();
          await expect(ui.row).not.toContainText("would be lost");
          expect(ui.sent).toEqual([null, { dropEdits: 3 }]);
        });

      test("shows the new number when it changed and asks again", async ({ page }) => {
        const ui = await open(page, [
          [409, asks(1)],
          [409, asks(2)],
          [200, { ok: true, dropped: 2 }],
        ]);
        await ui.undo.click();
        await expect(ui.row).toContainText("1 edit would be lost");
        await ui.confirm.click();
        await expect(ui.row).toContainText("2 edits would be lost");
        await ui.confirm.click();
        await expect(ui.row).toContainText("Undone");
        expect(ui.sent).toEqual([null, { dropEdits: 1 }, { dropEdits: 2 }]);
      });

      test("works from the keyboard", async ({ page }) => {
        const ui = await open(page, [
          [409, asks(2)],
          [409, asks(2)],
          [409, asks(2)],
          [200, { ok: true, dropped: 2 }],
        ]);
        await ui.undo.focus();
        await page.keyboard.press("Enter");
        await expect(ui.cancel).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(ui.row).not.toContainText("would be lost");
        await expect(ui.undo).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(ui.cancel).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(ui.undo).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(ui.cancel).toBeFocused();
        await ui.confirm.focus();
        await page.keyboard.press("Enter");
        await expect(ui.row).toContainText("Undone");
      });

      test("lists what is in the way with links and no button", async ({ page }) => {
        const ui = await open(page, [[409, BLOCKED]]);
        await ui.undo.click();
        await expect(ui.row).toContainText("Undo first");
        await expect(ui.row).toContainText("1 more");
        await expect(ui.confirm).toHaveCount(0);
        await expect(ui.undo).toBeVisible();
        const links = ui.row.getByRole("link");
        await expect(links).toHaveText([/Corner Deli/, /Rule Coffee/, /Bill Rent/]);
        await expect(links.nth(0)).toHaveAttribute("href", "#/spending/transactions?tx=t-old");
        await expect(links.nth(1)).toHaveAttribute("href", "#/settings/rules/view/rule1");
        await expect(links.nth(2)).toHaveAttribute("href", "#/budget/bills/bill1");
      });

      for (const [name, answer] of [
        ["question", asks(3)],
        ["list", BLOCKED],
      ] as const)
        test(`gives the ${name} the same space above as below`, async ({ page }) => {
          const ui = await open(page, [[409, answer]]);
          await ui.undo.click();
          const line = ui.row.locator(".act-ask");
          await expect(line).toBeVisible();
          await ui.row.locator(".act-row").hover();
          const space = await line.evaluate((el) => {
            const boxes = [...el.querySelectorAll("button, a, li, span")].map((n) =>
              n.getBoundingClientRect(),
            );
            const outer = el.getBoundingClientRect();
            const above = el.previousElementSibling?.getBoundingClientRect().bottom ?? 0;
            return {
              above: Math.min(...boxes.map((b) => b.top)) - above,
              below: outer.bottom - Math.max(...boxes.map((b) => b.bottom)),
            };
          });
          expect(Math.round(space.above)).toBe(8);
          expect(Math.round(space.below)).toBe(8);
        });

      test("keeps the count of the rest in line with the links", async ({ page }) => {
        const ui = await open(page, [[409, BLOCKED]]);
        await ui.undo.click();
        const middle = async (target: Locator) => {
          const box = await target.boundingBox();
          return box ? box.y + box.height / 2 : 0;
        };
        const last = ui.row.getByRole("link", { name: "Bill Rent" });
        const rest = ui.row.getByRole("listitem").filter({ hasText: "1 more" });
        await expect(rest).toBeVisible();
        expect(Math.abs((await middle(last)) - (await middle(rest)))).toBeLessThanOrEqual(2);
        const list = await ui.row.getByRole("list").boundingBox();
        expect(list?.height).toBeLessThanOrEqual(2 * 44);
      });

      test("shows a filter or a deleted row as text", async ({ page }) => {
        const ui = await open(page, [
          [
            409,
            { ...BLOCKED, blockers: [{ type: "filter", name: "Filter Trips", date: "" }], more: 0 },
          ],
        ]);
        await ui.undo.click();
        await expect(ui.row).toContainText("Filter Trips");
        await expect(ui.row.getByRole("link")).toHaveCount(0);
      });

      test("keeps every control in view and big enough to touch", async ({ page }) => {
        const ui = await open(page, [[409, asks(3)]]);
        await ui.undo.click();
        for (const control of [ui.cancel, ui.confirm]) {
          const box = await control.boundingBox();
          expect(box && box.x >= 0 && box.x + box.width <= size.width).toBe(true);
          if (size.width < 640) expect(box?.height).toBeGreaterThanOrEqual(44);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          size.width,
        );
      });
    });
  }

  test("Escape and a second row leave an undo in flight alone", async ({ page }) => {
    const ui = await openTwo(page);
    await ui.undo.click();
    await ui.confirm.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => ui.sent.length).toBe(1);
    await page.keyboard.press("Escape");
    await expect(ui.row).toContainText("3 edits would be lost");
    await expect(ui.other).toBeDisabled();
    await expect(ui.cancel).toHaveAttribute("aria-disabled", "true");
    ui.release();
    await expect(ui.row).toContainText("Undone");
  });

  test("the question arrives with Cancel already focused", async ({ page }) => {
    const ui = await open(page, [[409, asks(3)]]);
    await expect(ui.undo).toBeVisible();
    // Read in the same task the question is added, before anything else can act on it.
    await page.evaluate(() => {
      new MutationObserver((_, watcher) => {
        if (!document.querySelector(".act-ask.confirm")) return;
        document.body.dataset.focusedOnArrival = document.activeElement?.textContent ?? "";
        watcher.disconnect();
      }).observe(document.body, { childList: true, subtree: true });
    });
    await ui.undo.click();
    await expect(page.locator("body")).toHaveAttribute("data-focused-on-arrival", "Cancel");
  });

  test("a double click cannot confirm a number that just arrived", async ({ page }) => {
    const ui = await open(page, [
      [409, asks(1)],
      [409, asks(7)],
      [200, { ok: true, dropped: 7 }],
    ]);
    await ui.undo.click();
    await ui.confirm.dblclick({ delay: 100 });
    await expect(ui.row).toContainText("7 edits would be lost");
    await expect(ui.cancel).toBeFocused();
    expect(ui.sent).toEqual([null, { dropEdits: 1 }]);
  });

  test("a new number puts the keyboard back on Cancel", async ({ page }) => {
    const ui = await open(page, [
      [409, asks(1)],
      [409, asks(7)],
    ]);
    await ui.undo.click();
    await ui.confirm.focus();
    await page.keyboard.press("Enter");
    await expect(ui.row).toContainText("7 edits would be lost");
    await expect(ui.cancel).toBeFocused();
  });

  test("a failed confirm leaves the keyboard on Undo sync", async ({ page }) => {
    const ui = await open(page, [
      [409, asks(2)],
      [500, { error: "Something broke" }],
    ]);
    await ui.undo.click();
    await ui.confirm.click();
    await expect(page.getByText("Something broke")).toBeVisible();
    await expect(ui.undo).toBeFocused();
  });

  test("the question goes when a newer run takes its place", async ({ page }) => {
    const ui = await openTwo(page);
    await ui.undo.click();
    await expect(ui.row).toContainText("3 edits would be lost");
    ui.newer();
    await page.locator("li").filter({ hasText: "Corner Deli" }).getByRole("button").last().click();
    await expect(ui.row).not.toContainText("would be lost");
    await expect(ui.confirm).toHaveCount(0);
    await ui.newest.getByRole("button", { name: /^Undo sync/ }).click();
    await ui.newest.getByRole("button", { name: "Confirm undo" }).click();
    await expect(ui.undo).toBeVisible();
    await expect(ui.confirm).toHaveCount(0);
  });

  test("a sync that cannot be asked about keeps the keyboard", async ({ page }) => {
    const ui = await open(page, [[409, { error: "A sync is running" }]]);
    await ui.undo.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("A sync is running")).toBeVisible();
    await expect(ui.undo).toBeFocused();
  });

  test("another refusal still shows as before", async ({ page }) => {
    const ui = await open(page, [[409, { error: "A sync is running" }]]);
    await ui.undo.click();
    await expect(page.getByText("A sync is running")).toBeVisible();
    await expect(ui.row).not.toContainText("would be lost");
    await expect(ui.undo).toBeVisible();
  });
};
