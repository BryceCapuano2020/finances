import {
  autoBudget,
  type BudgetLine,
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  mergeBudgetLines,
  monthOf,
  type PlanRowView,
  plannedTotalCents,
  planView,
  type Snapshot,
  suggestBudget,
} from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { openDemo, openUnplanned, pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const JAN = "2027-01";
const NOW = monthOf(DEMO_TODAY);
const snapshot = demoSnapshot();
const nameOf = new Map(snapshot.categories.map((c) => [c.id, c.name]));
const typed = snapshot.budget.filter((l) => l.month === JAN);
const lines = suggestBudget(typed, autoBudget(snapshot, JAN));

const card = (page: Page, title: string) => page.locator(`section.card[aria-label="${title}"]`);
const view = (page: Page, name: "Against plan" | "Against avg month") =>
  page.getByRole("button", { name, exact: true }).click();
const percent = (style: string) => Number.parseFloat(style);
const styleOf = (locator: Locator, key: "width" | "left") =>
  locator.evaluate((el, k) => (el as HTMLElement).style[k], key);
const clamped = (share: number) => Math.min(100, Math.max(0, share * 100));

const openSuggestion = async (page: Page) => {
  await openUnplanned(page, `/budget?p=month:${JAN}-01`);
  await page.getByRole("button", { name: "Suggest a budget" }).click();
  await page.keyboard.press("Escape");
  return card(page, "Suggested budget");
};

test.describe("suggested budget", () => {
  test("each row and the aside equal core suggestBudget and plannedTotalCents", async ({
    page,
  }) => {
    const suggested = await openSuggestion(page);
    expect(lines.length).toBeGreaterThan(0);
    await expect(suggested.locator("tbody tr")).toHaveCount(lines.length);
    for (const line of lines) {
      const name = nameOf.get(line.categoryId) ?? line.categoryId;
      await expect(suggested.getByLabel(`Budget for ${name} suggestion`)).toHaveValue(
        formatDollars(line.plannedCents),
      );
    }
    const total = plannedTotalCents(typed, lines);
    expect(formatDollars(total)).toBe("$3,408");
    await expect(suggested.locator(".card-head .aside")).toHaveText(
      `${formatDollars(total)} planned`,
    );
  });

  test("setting Groceries to $500 moves the aside to the core total", async ({ page }) => {
    const suggested = await openSuggestion(page);
    const cell = suggested.getByLabel("Budget for Groceries suggestion");
    await cell.fill("500");
    await cell.press("Enter");
    const edited: BudgetLine[] = lines.map((l) =>
      l.categoryId === "groceries" ? { ...l, plannedCents: 50_000 } : l,
    );
    await expect(suggested.locator(".card-head .aside")).toHaveText(
      `${formatDollars(plannedTotalCents(typed, edited))} planned`,
    );
  });
});

const coreRows = (from: Snapshot, averages: boolean): Map<string, PlanRowView> =>
  new Map(
    planView(from, NOW, { averages, today: DEMO_TODAY })
      .sections.flatMap((s) => s.rows)
      .map((r) => [r.name, r]),
  );

const planRows = (page: Page) =>
  page.locator("section.card tr.plan-row").filter({ has: page.locator(".plan-track") });

const expectPlanBars = async (page: Page, rows: Map<string, PlanRowView>): Promise<string[]> => {
  const shown = planRows(page);
  await expect(shown.first()).toBeVisible();
  const seen: string[] = [];
  for (const tr of await shown.all()) {
    const name = await tr.locator(".plan-link").innerText();
    const bar = rows.get(name)?.bar;
    expect(bar, name).toBeTruthy();
    if (!bar) continue;
    seen.push(name);
    expect(percent(await styleOf(tr.locator(".plan-track .fill"), "width"))).toBeCloseTo(
      bar.fill * 100,
      1,
    );
    const spill = tr.locator(".plan-track .plan-spill");
    if (bar.spill > 0)
      expect(percent(await styleOf(spill, "width"))).toBeCloseTo(bar.spill * 100, 1);
    else await expect(spill).toHaveCount(0);
  }
  return seen;
};

test.describe("plan bars", () => {
  test("Against plan bars equal core planView row bars", async ({ page }) => {
    await openDemo(page, "/budget");
    await view(page, "Against plan");
    const seen = await expectPlanBars(page, coreRows(snapshot, false));
    expect(seen).toEqual(expect.arrayContaining(["Groceries", "Coffee shops"]));
  });

  test("a negative rollover shrinks the bar, and one at or below zero plan has none", async ({
    page,
  }) => {
    const live = demoSnapshot();
    live.categories = live.categories.map((c) =>
      c.id === "restaurants" ? { ...c, rollover: true } : c,
    );
    live.budget = live.budget.map((l) => {
      if (l.month !== NOW) return l;
      if (l.categoryId === "groceries") return { ...l, rolloverCents: -26_300 };
      if (l.categoryId === "restaurants") return { ...l, rolloverCents: -60_000 };
      return l;
    });
    await openLive(page, "/budget", {
      "GET /api/snapshot": (r) =>
        r.fulfill({ contentType: "application/json", body: JSON.stringify(live) }),
    });
    await page.locator("main h1").waitFor();
    await view(page, "Against plan");
    const rows = coreRows(live, false);
    expect(rows.get("Groceries")?.rolloverCents).toBe(-26_300);
    expect(rows.get("Restaurants")?.bar).toBeNull();
    const groceries = card(page, "Flexible").locator("tr.plan-row", { hasText: "Groceries" });
    await expect(groceries.locator(".plan-roll")).toHaveText("-$263 rollover");
    const seen = await expectPlanBars(page, rows);
    expect(seen).toContain("Groceries");
    expect(seen).not.toContain("Restaurants");
    const restaurants = card(page, "Flexible").locator("tr.plan-row", { hasText: "Restaurants" });
    await expect(restaurants.locator(".plan-track")).toHaveCount(0);
  });

  test("Against avg month bars and ticks equal core avgBar", async ({ page }) => {
    await openDemo(page, "/budget");
    await view(page, "Against avg month");
    const rows = coreRows(snapshot, true);
    const shown = card(page, "Flexible").locator("tbody tr.plan-row");
    await expect(shown.first()).toBeVisible();
    let ticked = 0;
    for (const tr of await shown.all()) {
      const name = await tr.locator("th[scope=row] .plan-link").innerText();
      const row = rows.get(name.trim());
      expect(row, name).toBeTruthy();
      const avgBar = row?.avgBar ?? null;
      const width = percent(await styleOf(tr.locator(".bar .fill"), "width"));
      expect(width).toBeCloseTo(clamped(avgBar?.fill ?? 0), 1);
      const tick = tr.locator(".bar .bar-tick");
      if (avgBar) {
        ticked++;
        expect(percent(await styleOf(tick, "left"))).toBeCloseTo(clamped(avgBar.tick), 1);
      } else await expect(tick).toHaveCount(0);
    }
    expect(ticked).toBeGreaterThan(0);
  });
});

test("a merge shows the core merged plan on Budget before and after a reload", async ({ page }) => {
  const merged = mergeBudgetLines(snapshot.budget, "coffee", "restaurants").find(
    (l) => l.month === NOW && l.categoryId === "restaurants",
  );
  expect(merged?.plannedCents).toBe(59_500);
  await openDemo(page, "/settings/categories");
  const row = page.locator("tr", { has: page.getByRole("rowheader", { name: "Coffee shops" }) });
  await row.getByRole("button", { name: "Coffee shops", exact: true }).click();
  const editor = page.locator(".drawer");
  await pick(editor, "Merge into", "Restaurants");
  await editor.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.locator(".toast")).toContainText("Merged Coffee shops into Restaurants");
  const plan = (p: Page) =>
    card(p, "Flexible").getByRole("button", { name: "Edit plan for Restaurants" });
  await page.goto("/?demo#/budget");
  await view(page, "Against plan");
  await expect(plan(page)).toHaveText(formatDollars(merged?.plannedCents ?? 0));
  await page.reload();
  await page.locator("main h1").waitFor();
  await expect(plan(page)).toHaveText(formatDollars(merged?.plannedCents ?? 0));
  await expect(card(page, "Flexible").getByText("Coffee shops")).toHaveCount(0);
});
