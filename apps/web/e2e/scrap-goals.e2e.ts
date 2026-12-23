import type { ChangeBatch, Rule } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { CHORD_MS } from "../src/lib/keyGate.ts";
import { goTo, openDemo, pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

// Goals were scrapped on 2026-12-15. Plan became Budget.

const hash = (page: Page) => page.evaluate(() => window.location.hash);
const nav = (page: Page, width: number) =>
  page.getByRole("navigation", { name: width > 640 ? "Main" : "Tabs" });

// Both key events are built before either is dispatched, so their timeStamps
// are microseconds apart. The first handler then stalls past the chord window,
// as a busy main thread would. The chord window is measured on event time, so
// the second key must still count. Nothing here waits on the real input
// pipeline, so it runs the same in every browser.
const STALL_MS = CHORD_MS * 1.5;

const pressStalled = (page: Page, keys: string[]) =>
  page.evaluate(
    ([keys, stall]) => {
      const events = keys.map(
        (key) =>
          new KeyboardEvent("keydown", {
            key,
            code: `Key${key.toUpperCase()}`,
            bubbles: true,
            cancelable: true,
          }),
      );
      const target = document.activeElement ?? document.body;
      const stallOnce = () => {
        const until = performance.now() + stall;
        while (performance.now() < until);
      };
      window.addEventListener("keydown", stallOnce, { once: true });
      for (const event of events) target.dispatchEvent(event);
    },
    [keys, STALL_MS] as const,
  );

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

for (const size of SIZES) {
  test.describe(`at ${size.width}`, () => {
    test.use({ viewport: size });

    test("the sidebar shows Budget with no sub-items and the page keeps its content", async ({
      page,
    }) => {
      await openDemo(page, "/budget");
      await expect(page).toHaveTitle("Budget | Ingot");
      const link = nav(page, size.width).getByRole("link", { name: /^Budget/ });
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(nav(page, size.width).getByRole("link", { name: "Goals" })).toHaveCount(0);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.getByRole("region", { name: "Sinking funds" })).toBeVisible();
      await expect(page.getByText("Third paycheck")).toBeVisible();
      await expect(page.getByText(/to savings/)).toBeVisible();
    });

    test("no screen shows the word goal", async ({ page }) => {
      for (const route of [
        "/spending",
        "/spending?view=cashflow",
        "/spending/transactions",
        "/review",
        "/budget",
        "/wealth",
        "/settings/categories",
        "/settings/rules",
        "/settings/connections",
        "/settings/activity",
        "/settings/display",
        "/settings/agents",
        "/settings/data",
      ]) {
        await openDemo(page, route);
        await expect(page.locator("main h1").first()).toBeVisible();
        expect(await page.locator("body").innerText(), route).not.toMatch(/goal/i);
      }
    });
  });
}

test.describe("old addresses land on Budget in one hop", () => {
  const SOURCES = [
    "/plan",
    "/plan/budget",
    "/plan/goals",
    "/plan/goals/g1",
    "/plan/goals/g1?goal=x",
    "/goals",
    "/recurring",
    "/budget?goal=g1",
    "/spending?goal=g1",
  ];
  for (const source of SOURCES) {
    test(source, async ({ page }) => {
      await page.goto(`/?demo#${source}`);
      await page.locator("main h1").waitFor();
      expect(await hash(page)).toBe("#/budget");
      await expect(page).toHaveTitle("Budget | Ingot");
      await expect(page.getByRole("region", { name: "Sinking funds" })).toBeVisible();
      const length = await page.evaluate(() => window.history.length);
      expect(length, "the redirect replaces the entry instead of adding one").toBeLessThanOrEqual(
        2,
      );
    });
  }

  test("a period survives the hop and the goal param does not", async ({ page }) => {
    await page.goto("/?demo#/plan/goals/g1?goal=x&p=month:2026-10-01");
    await page.locator("main h1").waitFor();
    expect(await hash(page)).toBe("#/budget?p=month:2026-10-01");
    await expect(page.locator("main h1")).toHaveText("October 2026");
  });

  test("Plan cash flow still lands on the Cash flow view", async ({ page }) => {
    await page.goto("/?demo#/plan/cash-flow");
    await page.locator("main h1").waitFor();
    expect(await hash(page)).toBe("#/spending?view=cashflow");
  });

  test("an in-app jump to an old address lands on Budget", async ({ page }) => {
    await openDemo(page, "/spending");
    await goTo(page, "/plan/goals");
    await expect.poll(() => hash(page)).toBe("#/budget");
  });
});

test.describe("shortcuts", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("g then b opens Budget, g then o does nothing, and the sheet drops o", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.keyboard.press("g");
    await page.keyboard.press("o");
    expect(await hash(page)).toBe("#/spending");
    await pressStalled(page, ["g", "b"]);
    await expect.poll(() => hash(page)).toBe("#/budget");
    await expect(page.getByRole("link", { name: "Budget" })).toHaveAttribute("aria-current", /./);
    await page.keyboard.press("?");
    const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(sheet).toBeVisible();
    await expect(sheet).not.toContainText(/goal/i);
    await expect(sheet.getByText("Budget", { exact: true })).toBeVisible();
  });

  test("the search palette offers Budget and no goal", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox").or(page.getByRole("textbox")).first().fill("goal");
    await expect(page.getByRole("dialog")).not.toContainText(/goal/i);
  });
});

const goalOnlyRule: Rule = {
  id: "goal-only",
  criteria: { merchant: { op: "eq", value: "Cafe Verde" } },
  actions: { linkGoalId: "g1" } as Rule["actions"],
};

const rulesWithGoalLink = () => ({
  ...demoSnapshot(),
  rules: [goalOnlyRule, ...demoSnapshot().rules],
});

test.describe("a rule whose only action was a goal link", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("shows No actions and a working Delete that is sent to the server", async ({ page }) => {
    const deleted: string[] = [];
    await openLive(page, "/settings/rules", {
      "GET /api/snapshot": (r) => r.fulfill({ json: rulesWithGoalLink() }),
      "DELETE /api/rules/goal-only": (r) => {
        deleted.push(r.request().url());
        return r.fulfill({ json: {} });
      },
    });
    await page.locator(".rules-unused summary").click();
    const row = page.locator("[data-rule='goal-only']");
    await expect(row.locator(".rule-then")).toHaveText("No actions");
    await expect(row).not.toContainText(/goal/i);
    await row.locator(".rule-when").click();
    const editor = page.getByRole("complementary", { name: "Edit rule" });
    await expect(editor).not.toContainText(/goal/i);
    await editor.getByRole("button", { name: "Delete rule" }).click();
    await expect(page.getByText("Rule deleted")).toBeVisible();
    await expect(row).toHaveCount(0);
    await expect.poll(() => deleted.length).toBe(1);
  });

  test("keeps the stored link when another field changes, and never matches", async ({ page }) => {
    const patches: unknown[] = [];
    await openLive(page, "/settings/rules", {
      "GET /api/snapshot": (r) => r.fulfill({ json: rulesWithGoalLink() }),
      "PATCH /api/rules/goal-only": (r) => {
        patches.push(r.request().postDataJSON());
        return r.fulfill({ json: { ...goalOnlyRule, actions: { hide: true } } });
      },
    });
    await page.locator(".rules-unused summary").click();
    await page.locator("[data-rule='goal-only'] .rule-when").click();
    const editor = page.getByRole("complementary", { name: "Edit rule" });
    await pick(editor, "Add action", "Hide from spending");
    await editor.getByRole("button", { name: "Save" }).click();
    await expect.poll(() => patches.length).toBe(1);
    expect(JSON.stringify(patches[0])).not.toMatch(/goal/i);
  });
});

const goalBatch = (): ChangeBatch => ({
  id: "old-goal",
  at: "2026-12-08T09:00:00Z",
  actor: { kind: "user" },
  rows: [
    {
      entity: "goal",
      entityId: "g1",
      field: "target_cents",
      before: 200_000,
      after: 240_000,
      label: "Trip fund",
    },
  ],
});

test.describe("Activity keeps an old goal entry as text", () => {
  for (const size of SIZES) {
    test(`at ${size.width} it has no link, no Undo and no console errors`, async ({ page }) => {
      await page.setViewportSize(size);
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      page.on("pageerror", (e) => errors.push(e.message));
      await openLive(page, "/settings/activity", {
        "GET /api/changes": (r) => r.fulfill({ json: { batches: [goalBatch()], next: null } }),
      });
      const entry = page.locator(".act-batch", { hasText: "Trip fund" });
      await expect(entry).toBeVisible();
      await expect(entry).toContainText("Goal Trip fund");
      await expect(entry.getByRole("link")).toHaveCount(0);
      await expect(entry.getByRole("button", { name: /Undo/ })).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }
});
