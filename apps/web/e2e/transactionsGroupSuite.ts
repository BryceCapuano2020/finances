import {
  breakdownView,
  type CategoryGroup,
  cashFlowViews,
  categoryGroupsView,
  DEMO_TODAY,
  demoSnapshot,
  formatNet,
  type PeriodKind,
  periodOf,
  shownCents,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

const demo = demoSnapshot();
const MONTH = "month:2030-12-01";
const PERIODS: [string, string][] = [
  ["Month", MONTH],
  ["Week", "week:2030-12-09"],
  ["Year", "year:2030-01-01"],
];

const rangeOf = (p: string) => {
  const [kind = "month", day = ""] = p.split(":");
  return periodOf(kind as PeriodKind, day);
};

const headings = (page: Page) => page.locator("[data-category-group] > h2 > button");
const headingOf = (page: Page, name: string) =>
  page.locator(`section[aria-label="${name}"] > h2 > button`);

const grouped = (from: string, to: string) =>
  `/spending/transactions?from=${from}&to=${to}&group=category`;

const expectedGroups = (from: string, to: string): CategoryGroup[] =>
  categoryGroupsView(
    demo,
    demo.transactions.filter((t) => t.date >= from && t.date <= to),
  );

export const defineGroupTests = (browser: string) => {
  for (const width of [1280, 390]) {
    test.describe(`Group by category at ${width}px in ${browser}`, () => {
      test.use({ timezoneId: "UTC", viewport: { width, height: 844 } });

      test("Day is the default and keeps the URL clean", async ({ page }) => {
        await openDemo(page, "/spending/transactions");
        await expect(
          page.getByRole("button", { name: /^Group/ }).filter({ hasText: "By day" }),
        ).toBeVisible();
        await expect(page.locator(".day-head").first()).toBeVisible();
        await expect(headings(page)).toHaveCount(0);
        expect(page.url()).not.toContain("group=");
      });

      test("the control switches to Category and back to Day", async ({ page }) => {
        await openDemo(page, "/spending/transactions");
        await pick(page, "Group", "Category");
        await expect(page).toHaveURL(/group=category/);
        await expect(headings(page).first()).toBeVisible();
        await expect(page.locator(".day-head")).toHaveCount(0);
        await pick(page, "Group", "Day");
        await expect(page).not.toHaveURL(/group=/);
        await expect(page.locator(".day-head").first()).toBeVisible();
      });

      test("headings come largest first with income and transfers after", async ({ page }) => {
        const { start, end } = rangeOf(MONTH);
        await openDemo(page, grouped(start, end));
        const want = expectedGroups(start, end);
        expect(want.length).toBeGreaterThan(3);
        await expect(headings(page)).toHaveCount(want.length);
        const names = await page.locator("[data-category-group] .cat-name").allTextContents();
        expect(names).toEqual(want.map((g) => g.name));
        const sections = want.map((g) => g.section);
        expect(sections).toEqual([...sections].sort((a, b) => order(a) - order(b)));
        for (const g of want.filter((x) => x.cents !== 0))
          await expect(headingOf(page, g.name)).toContainText(formatNet(g.cents));
      });

      test("income shows money in with a plus and green", async ({ page }) => {
        const { start, end } = rangeOf(MONTH);
        await openDemo(page, grouped(start, end));
        const total = headingOf(page, "Paychecks").locator(".cat-total");
        await expect(total).toHaveText(/^\+\$/);
        await expect(total).toHaveClass(/pos/);
      });

      for (const [label, p] of PERIODS) {
        test(`${label}: each spending heading equals its Breakdown slice`, async ({ page }) => {
          const { start, end } = rangeOf(p);
          const { slices } = breakdownView(demo, start, end);
          const all = [...slices, ...slices.flatMap((s) => s.inside ?? [])].filter(
            (s) => s.categoryId,
          );
          expect(all.length).toBeGreaterThan(0);
          await openDemo(page, `/spending?p=${p}`);
          await page.getByRole("link", { name: "All categories" }).click();
          await expect(page).toHaveURL(/group=category/);
          // Breakdown rows are apportioned to add up to their total, so a heading
          // may sit one dollar from its slice.
          const near = (cents: number) =>
            new RegExp(
              [-100, 0, 100].map((d) => formatNet(cents + d).replace(/[$+]/g, "\\$&")).join("|"),
            );
          for (const s of all) await expect(headingOf(page, s.name)).toContainText(near(s.cents));
        });
      }

      test("the income heading equals the Cash flow Paychecks figure", async ({ page }) => {
        const { start, end } = rangeOf(MONTH);
        const flow = cashFlowViews(demo, start, end, DEMO_TODAY).soFar;
        const node = flow.nodes.find((n) => n.kind === "income" && n.label === "Paychecks");
        expect(node).toBeDefined();
        const landed = (node?.valueCents ?? 0) - (node?.projectedCents ?? 0);
        await openDemo(page, grouped(start, end));
        await expect(headingOf(page, "Paychecks")).toContainText(formatNet(-shownCents(landed)));
      });

      test("the rows under a heading add up to its total", async ({ page }) => {
        const { start, end } = rangeOf(MONTH);
        await openDemo(page, grouped(start, end));
        const want = expectedGroups(start, end).filter((g) => g.section === "spending");
        for (const g of want.slice(0, 4)) {
          const section = page.locator(`section[aria-label="${g.name}"]`);
          const texts = await section.locator(".tx-block .num.r").allTextContents();
          const cents = texts.map((t) => Math.round(Number(t.replace(/[^0-9.-]/g, "")) * 100));
          const signs = texts.map((t) => (t.includes("+") ? 1 : -1));
          const shown = cents.reduce((sum, c, i) => sum + Math.abs(c) * (signs[i] ?? -1), 0);
          expect(-shown).toBe(g.cents);
        }
      });

      test("a heading opens and closes by click, Enter and Space", async ({ page }) => {
        const { start, end } = rangeOf(MONTH);
        await openDemo(page, grouped(start, end));
        const name = expectedGroups(start, end)[0]?.name ?? "";
        const head = headingOf(page, name);
        const rows = page.locator(`section[aria-label="${name}"] [data-tx-id]`);
        await expect(head).toHaveAttribute("aria-expanded", "true");
        expect(await rows.count()).toBeGreaterThan(0);
        await head.click();
        await expect(head).toHaveAttribute("aria-expanded", "false");
        await expect(rows).toHaveCount(0);
        await head.focus();
        await page.keyboard.press("Enter");
        await expect(head).toHaveAttribute("aria-expanded", "true");
        expect(await rows.count()).toBeGreaterThan(0);
        await page.keyboard.press("Space");
        await expect(head).toHaveAttribute("aria-expanded", "false");
        await expect(rows).toHaveCount(0);
        await page.keyboard.press("Space");
        await expect(head).toHaveAttribute("aria-expanded", "true");
      });

      test("group=category survives filter changes", async ({ page }) => {
        const { start, end } = rangeOf(MONTH);
        await openDemo(page, grouped(start, end));
        await page.getByRole("searchbox", { name: "Search" }).fill("a");
        await expect(page).toHaveURL(/q=a/);
        await expect(page).toHaveURL(/group=category/);
        await pick(page, "Direction", "Out");
        await expect(page).toHaveURL(/dir=out/);
        await expect(page).toHaveURL(/group=category/);
        await page.getByRole("button", { name: "Clear", exact: true }).click();
        await expect(page).toHaveURL(/group=category/);
        await expect(headings(page).first()).toBeVisible();
      });

      test("Recent's All transactions stays by day", async ({ page }) => {
        await openDemo(page, `/spending?p=${MONTH}`);
        await page.getByRole("link", { name: "All transactions" }).click();
        await expect(page).toHaveURL(/spending\/transactions/);
        expect(page.url()).not.toContain("group=");
        await expect(page.locator(".day-head").first()).toBeVisible();
      });

      test("a heading is a 44px tap target on a phone", async ({ page }) => {
        test.skip(width > 600, "phone width only");
        const { start, end } = rangeOf(MONTH);
        await openDemo(page, grouped(start, end));
        const box = await headings(page).first().boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true);
      });

      test("a row opens its panel from under a heading", async ({ page }) => {
        const { start, end } = rangeOf(MONTH);
        await openDemo(page, grouped(start, end));
        await page.locator("[data-category-group] [data-tx-id] .tx-main").first().click();
        await expect(page).toHaveURL(/tx=/);
        await expect(page).toHaveURL(/group=category/);
      });
    });
  }
};

const order = (section: string): number =>
  ["spending", "uncategorized", "income", "transfer"].indexOf(section);
