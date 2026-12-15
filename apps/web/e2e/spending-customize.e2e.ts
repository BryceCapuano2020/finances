import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const card = (page: Page) => page.locator('section[aria-label="Spending pace"]');
const customize = (page: Page) => card(page).getByRole("button", { name: "Customize" });

const pickChart = async (page: Page, label: string) => {
  await customize(page).click();
  await page.getByRole("radio", { name: label, exact: true }).check();
  await page.keyboard.press("Escape");
};

test("Customize opens two radio groups with the defaults selected", async ({ page }) => {
  await openDemo(page, "/spending");
  await customize(page).click();
  const dialog = page.getByRole("dialog", { name: "Customize chart" });
  await expect(dialog.getByRole("radio")).toHaveCount(6);
  await expect(dialog.getByRole("radio", { name: "Flexible only" })).toBeChecked();
  await expect(dialog.getByRole("radio", { name: "Average month" })).toBeChecked();
  await expect(dialog.getByRole("radio", { name: "Previous month" })).not.toBeChecked();
  await expect(card(page).locator(".compare-chip").getByRole("button")).toHaveCount(0);
});

test("Escape and an outside click close it and return focus to the button", async ({ page }) => {
  await openDemo(page, "/spending");
  await customize(page).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Customize chart" })).toHaveCount(0);
  await expect(customize(page)).toBeFocused();
  await customize(page).click();
  await page.locator("main h1").first().click();
  await expect(page.getByRole("dialog", { name: "Customize chart" })).toHaveCount(0);
  await expect(customize(page)).toBeFocused();
});

test("the chip shows only an arrow and an amount, with the comparison for screen readers", async ({
  page,
}) => {
  await openDemo(page, "/spending");
  const chip = card(page).locator(".compare-chip");
  await expect(chip.locator("svg")).toHaveCount(1);
  await expect(chip.locator(".sr")).toHaveText(/^(Up|Down) \$[\d,]+ versus avg month by today$/);
  await expect(chip.locator("> span[aria-hidden]")).toHaveText(/^\$[\d,]+$/);
  expect((await chip.locator(".sr").boundingBox())?.width).toBeLessThanOrEqual(1);
  await expect(card(page).locator(".hero-lead .label")).toHaveText("Flexible spent");
});

test("the hero has no side column, legend, fills or gridlines", async ({ page }) => {
  await openDemo(page, "/spending");
  await expect(card(page).locator(".spend-end")).toHaveCount(2);
  await expect(card(page).locator(".spend-side-stats")).toHaveCount(0);
  await expect(card(page).getByText("Bills paid")).toHaveCount(0);
  await expect(card(page).getByRole("list", { name: "Chart key" })).toHaveCount(0);
  await expect(card(page).locator(".spend-plot path[fill]:not([fill='none'])")).toHaveCount(0);
  await expect(card(page).locator(".spend-grid, .spend-ytick, .spend-spent")).toHaveCount(0);
  const figures = card(page).locator(".hero-stats .hero-fig");
  await expect(figures.nth(0).locator(".label")).toHaveText("Bills left");
  await expect(figures.nth(0).locator(".value")).toHaveText(/^\$[\d,]+$/);
  await expect(figures.nth(1).locator(".label")).toHaveText("Days left");
  await expect(figures.nth(1).locator(".value")).toHaveText(/^\d+$/);
});

test("difference only draws one line around zero with side labels", async ({ page }) => {
  await openDemo(page, "/spending");
  await pickChart(page, "Difference only");
  await expect(card(page).getByText("More than avg month")).toBeVisible();
  await expect(card(page).getByText("Less than avg month")).toBeVisible();
  await expect(card(page).locator(".spend-ref")).toHaveCount(0);
  await expect(card(page).locator(".hero-lead .label")).toHaveText("Against avg month");
  await expect(card(page).locator(".hero-number")).toHaveText(/^\+?\$\d/);
  const plot = card(page).locator(".spend-plot");
  const box = await plot.boundingBox();
  await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) * 0.2, (box?.y ?? 0) + 60);
  const tip = card(page).getByTestId("spend-tip");
  await expect(tip).toContainText("Difference");
  await expect(tip).toContainText("Spent");
  await expect(tip).toContainText("Avg month");
});

test("the band mode lists bills in the tip", async ({ page }) => {
  await openDemo(page, "/spending");
  await pickChart(page, "All spending, bills as a band");
  await expect(card(page).locator(".hero-lead .label")).toHaveText("Spent");
  await expect(card(page).locator(".spend-end", { hasText: "Projected" })).toBeVisible();
  const box = await card(page).locator(".spend-plot").boundingBox();
  await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) * 0.5, (box?.y ?? 0) + 60);
  await expect(card(page).getByTestId("spend-tip")).toContainText("Bills so far");
});

test("the compare choice renames the chip and labels", async ({ page }) => {
  await openDemo(page, "/spending");
  await customize(page).click();
  await page.getByRole("radio", { name: "Previous month" }).check();
  await expect(card(page).locator(".compare-chip")).toContainText("versus Nov");
  await expect(card(page).locator(".spend-end", { hasText: "Nov" })).toBeVisible();
});

test("the choice is saved on the server and survives a reload", async ({ page }) => {
  let saved: Record<string, unknown> = {};
  const snapshot = () => ({ ...demoSnapshot(), preferences: saved });
  const handlers = {
    "GET /api/snapshot": (r: import("@playwright/test").Route) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snapshot()) }),
    "PATCH /api/preferences": async (r: import("@playwright/test").Route) => {
      saved = { ...saved, ...r.request().postDataJSON() };
      await respond(200, { preferences: [] })(r);
    },
  };
  await openLive(page, "/spending", handlers);
  await pickChart(page, "Difference only");
  await customize(page).click();
  await page.getByRole("radio", { name: "Previous month" }).check();
  await expect.poll(() => saved).toEqual({ spendingChart: "difference", compareTo: "previous" });
  await page.reload();
  await expect(card(page).locator(".hero-lead .label")).toHaveText("Against Nov");
  await customize(page).click();
  await expect(page.getByRole("radio", { name: "Difference only" })).toBeChecked();
  const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(storage).not.toMatch(/difference|previous/);
});

test("no app text, label or title says hero", async ({ page }) => {
  await openDemo(page, "/spending");
  await customize(page).click();
  const found = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll("*")) {
      for (const attr of ["aria-label", "title", "placeholder", "alt"]) {
        const v = el.getAttribute(attr);
        if (v && /\bhero\b/i.test(v)) out.push(`${attr}: ${v}`);
      }
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (/\bhero\b/i.test(n.textContent ?? "")) out.push(n.textContent ?? "");
    }
    return out;
  });
  expect(found).toEqual([]);
});

test("popover radios stay 16px with 36px rows on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDemo(page, "/spending");
  await customize(page).click();
  const radio = await page.getByRole("radio", { name: "Flexible only" }).boundingBox();
  expect(Math.round(radio?.width ?? 0)).toBe(16);
  const row = await page.locator(".customize-option").first().boundingBox();
  expect(row?.height).toBeLessThanOrEqual(40);
});

test("x axis labels never overlap on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDemo(page, "/spending");
  await pickChart(page, "All spending, bills as a band");
  const rects = await card(page)
    .locator(".spend-xtick")
    .evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect()).map((r) => ({ left: r.left, right: r.right })),
    );
  expect(rects.length).toBeGreaterThan(1);
  rects.slice(1).forEach((r, i) => {
    expect(r.left).toBeGreaterThanOrEqual((rects[i]?.right ?? 0) + 4);
  });
});
