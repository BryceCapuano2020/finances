import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const group = (page: Page, name: string) => page.locator(`section.card[aria-label="${name}"]`);

test("disabled connection buttons share one grey style", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  const look = async (name: string) =>
    page
      .getByRole("button", { name })
      .first()
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return { background: s.backgroundColor, color: s.color, opacity: s.opacity };
      });
  const reference = await look("Reconnect");
  for (const name of ["Sign in", "Add bank", "Add investments"])
    expect(await look(name)).toEqual(reference);
});

test("bill names start at the same x at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openDemo(page, "/plan");
  const xs = await group(page, "Bills")
    .locator("tbody .plan-link")
    .evaluateAll((links) => links.map((l) => Math.round(l.getBoundingClientRect().x)));
  expect(xs.length).toBeGreaterThan(1);
  expect(new Set(xs).size).toBe(1);
});

test("the Check chip explains itself", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const chip = page.locator(".check-mark").first();
  await expect(chip).toHaveAttribute("title", "Category may be wrong");
});

test("sinking funds match the other plan tables", async ({ page }) => {
  await openDemo(page, "/plan");
  const funds = group(page, "Sinking funds");
  const rows = funds.locator("tbody tr");
  expect(await rows.count()).toBeGreaterThan(0);
  await expect(rows.first().locator(".plan-icon svg")).toBeVisible();
  const head = (scope: ReturnType<typeof group>) =>
    scope
      .locator("thead th")
      .first()
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.fontSize, s.fontWeight, s.color, s.textTransform];
      });
  expect(await head(funds)).toEqual(await head(group(page, "Bills")));
  const remove = rows.first().getByRole("button", { name: /Remove fund/ });
  await expect(remove).toHaveCSS("opacity", "0");
  await rows.first().hover();
  await expect(remove).toHaveCSS("opacity", "1");
  await page.mouse.move(0, 0);
  await remove.focus();
  await expect(remove).toHaveCSS("opacity", "1");
});

test("non-monthly rows with no spend and no plan fold into unused whatever their average", async ({
  page,
}) => {
  await openDemo(page, "/plan");
  const rows = group(page, "Non-monthly").locator("tbody tr");
  for (const row of await rows.all()) {
    const spent = await row.locator("td.num").first().innerText();
    expect(spent).not.toMatch(/^\$0\b/);
  }
});

test("plan header fits at phone width", async ({ page }) => {
  for (const width of [375, 400, 430, 500, 520]) {
    await page.setViewportSize({ width, height: 800 });
    await openDemo(page, "/plan");
    const toggle = page.locator("fieldset.segmented").first();
    const box = await toggle.boundingBox();
    expect((box?.x ?? -1) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    expect(box?.x).toBeGreaterThanOrEqual(0);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const tops = await page
      .locator('section[aria-label="Budget pace"] .tile')
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(tops.length).toBe(3);
    if (width <= 480) expect(tops[2]).toBe(tops[1]);
    if (width <= 640) {
      const choose = await page.locator(".choose-categories").boundingBox();
      expect(box?.y ?? 0).toBeGreaterThan((choose?.y ?? 0) + (choose?.height ?? 0) - 1);
    }
    const head = await page.locator("header.page-head").first().boundingBox();
    const last = await page
      .locator("header.page-head fieldset.segmented button")
      .last()
      .boundingBox();
    expect((last?.x ?? 0) + (last?.width ?? 0)).toBeLessThanOrEqual(
      (head?.x ?? 0) + (head?.width ?? 0) + 0.5,
    );
  }
});
