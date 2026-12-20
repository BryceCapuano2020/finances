import { type Browser, chromium, expect, type Page, test, webkit } from "@playwright/test";
import { goTo, openDemo, pick } from "./helpers.ts";

test.use({ reducedMotion: "reduce" });

const shot = (name: string) =>
  `/private/tmp/claude-501/s/004903207650/scratchpad/category-page/${name}.png`;

const openFromBreakdown = async (page: Page) => {
  await openDemo(page, "/spending");
  const row = page.locator('.breakdown li[data-category="Groceries"]');
  const name = (await row.getAttribute("data-category")) ?? "";
  await row.locator("[data-open-category]").first().click();
  return { name, panel: page.getByRole("complementary", { name: `${name} details` }) };
};

test("a Breakdown row opens the category panel with chart, pace, merchants, transactions and history", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { name, panel } = await openFromBreakdown(page);
  await expect(panel).toBeVisible();
  await expect(panel.locator(".obj-figure .label")).toHaveText("Spent this month");
  await expect(panel.locator(".obj-figure .value")).toHaveText(/^\$\d/);
  await expect(panel.locator(".year-bar")).toHaveCount(12);
  await expect(panel.locator(".year-avg")).toHaveCount(1);
  await expect(panel.getByRole("heading", { name: /^Top merchants/ }).first()).toBeVisible();
  await expect(panel.locator("[data-category-transactions] [data-tx-id]").first()).toBeVisible();
  await expect(panel.getByRole("region", { name: "History" })).toBeVisible();
  await page.screenshot({ path: shot("panel-1440"), animations: "disabled" });

  await panel.locator("[data-merchant-link]").first().click();
  await expect(page.getByRole("complementary", { name: /details$/ })).not.toHaveAccessibleName(
    `${name} details`,
  );
});

test("opening a transaction from the category panel shows the details panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { panel } = await openFromBreakdown(page);
  await panel.locator("[data-category-transactions] .tx-main").first().click();
  await expect(page.locator(".drawer").last().locator("textarea, input").first()).toBeVisible();
});

test("the plan is set inline for the current month and the plan line appears", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { panel } = await openFromBreakdown(page);
  await panel.getByRole("button", { name: /^(Edit|Set) plan for/ }).click();
  const input = panel.getByRole("textbox", { name: /^Plan for/ });
  await input.fill("777");
  await input.press("Enter");
  await expect(panel.getByRole("button", { name: /^Edit plan for/ })).toHaveText("$777");
  await expect(panel.getByTestId("plan-line")).toHaveCount(1);
});

test("picking a past month lists that month and locks the plan", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { panel } = await openFromBreakdown(page);
  await panel.locator(".year-bar").nth(8).click();
  await expect(panel.locator(".year-bar.selected")).toHaveCount(1);
  await panel.locator(".obj-head").hover();
  await expect(panel.locator(".obj-figure .label")).toContainText("Spent");
  await expect(panel.getByRole("button", { name: /plan for/i })).toHaveCount(0);
});

test("hover on a Breakdown name still shows the sparkline", async ({ page }) => {
  await openDemo(page, "/spending");
  await page.locator(".breakdown li[data-category] [data-open-category]").first().hover();
  await expect(page.locator(".trend-tip")).toBeVisible();
});

test("a Plan category name opens the panel, and the page URL works at 375", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, "/budget");
  const link = page.locator("[data-open-category]").first();
  const id = (await link.getAttribute("data-open-category")) ?? "";
  await link.click();
  await expect(page.locator(".obj-panel")).toBeVisible();
  await page.screenshot({ path: shot("plan-panel-1440"), animations: "disabled" });
  await page.getByRole("link", { name: "Open as page" }).click();
  await expect(page).toHaveURL(new RegExp(`#/spending/category/${id}`));
  await expect(page.locator("main h1")).toBeVisible();
  await page.screenshot({ path: shot("page-1440"), animations: "disabled" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: shot("page-375"), fullPage: true, animations: "disabled" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("each bar reads out month and amount on hover at 1440", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { panel } = await openFromBreakdown(page);
  await expect(panel.locator(".obj-swatch.plan")).toHaveCount(1);
  await expect(panel.locator(".obj-swatch.avg")).toHaveCount(1);
  await panel.locator(".year-bar").nth(3).hover();
  await expect(panel.locator(".obj-figure .label")).toHaveText(/^\w{3} \d{4}$/);
  await expect(panel.locator(".obj-figure .value")).toHaveText(/^\$[\d,]+$/);
});

test("each bar reads out month and amount on tap at 390", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const { panel } = await openFromBreakdown(page);
  const before = await panel.locator(".obj-figure .label").innerText();
  await panel.locator(".year-bar").nth(3).tap();
  await expect(panel.locator(".obj-figure .label")).not.toHaveText(before);
  await expect(panel.locator(".obj-figure .label")).toHaveText(/^\w{3} \d{4}$/);
  await expect(panel.locator(".obj-figure .value")).toHaveText(/^\$[\d,]+$/);
  await context.close();
});

test("month bars are 44px wide and the strip starts at the newest month at 390", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const { panel } = await openFromBreakdown(page);
  const bars = panel.locator(".year-bar");
  const count = await bars.count();
  for (let i = 0; i < count; i++) {
    const box = await bars.nth(i).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
  const strip = panel.locator(".year-bars");
  const scrolled = await strip.evaluate(
    (el) => el.scrollLeft > 0 && el.scrollWidth > el.clientWidth,
  );
  expect(scrolled).toBe(true);
  await expect(bars.nth(count - 1)).toBeInViewport();
  const before = await panel.locator(".obj-figure .label").innerText();
  await bars.nth(count - 2).tap();
  await expect(panel.locator(".obj-figure .label")).not.toHaveText(before);
  await expect(bars.nth(count - 2)).toHaveClass(/selected/);
  await context.close();
});

test("a single merchant and a single-row day do not repeat the headline", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { panel } = await openFromBreakdown(page);
  await expect(panel.getByRole("heading", { name: /^Top merchants Dec/ })).toHaveCount(0);
});

test.describe("verifier fixes", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a refund category hero shows plus and green", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.locator(".breakdown li", { hasText: "Other" }).getByRole("button").click();
    await page.locator("[data-open-category]", { hasText: "Public transit" }).click();
    const value = page
      .getByRole("complementary", { name: "Public transit details" })
      .locator(".obj-figure .value");
    await expect(value).toHaveText("+$5");
    await expect(value).toHaveClass(/pos/);
  });

  test("an inline plan edit offers Undo that restores the plan", async ({ page }) => {
    const { panel } = await openFromBreakdown(page);
    const before = await panel.getByRole("button", { name: /^Edit plan for/ }).innerText();
    await panel.getByRole("button", { name: /^Edit plan for/ }).click();
    const input = panel.getByRole("textbox", { name: /^Plan for/ });
    await input.fill("333");
    await input.press("Enter");
    await expect(panel.getByRole("button", { name: /^Edit plan for/ })).toHaveText("$333");
    await page.locator(".toast-action").click();
    await expect(panel.getByRole("button", { name: /^Edit plan for/ })).toHaveText(before);
  });

  test("Plan Bills rows open the bill, which links to the category object", async ({ page }) => {
    await openDemo(page, "/budget");
    await page.getByRole("region", { name: "Bills" }).locator("[data-open-bill]").first().click();
    await page.locator(".obj-panel [data-open-category]").click();
    await expect(page.locator(".obj-panel [data-category-transactions]")).toBeVisible();
  });

  test("the Categories editor wins over a category panel param", async ({ page }) => {
    await page.goto("/?demo#/settings/categories?category=groceries&categoryPage=groceries");
    await expect(page.locator(".drawer")).toHaveCount(1);
    await expect(page.locator(".obj-panel")).toHaveCount(0);
  });

  test("Escape in the plan input cancels the edit and keeps the panel", async ({ page }) => {
    const { panel } = await openFromBreakdown(page);
    await panel.getByRole("button", { name: /^Edit plan for/ }).click();
    await panel.getByRole("textbox", { name: /^Plan for/ }).press("Escape");
    await expect(panel.getByRole("textbox", { name: /^Plan for/ })).toHaveCount(0);
    await expect(panel).toBeVisible();
  });

  test("double-clicking a Breakdown name leaves the panel open", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.locator(".breakdown li[data-category='Groceries'] [data-open-category]").dblclick();
    await page.waitForTimeout(500);
    await expect(page.getByRole("complementary", { name: "Groceries details" })).toBeVisible();
  });
});

test("a split transaction shows each line on its own category page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, "/spending/transactions");
  const row = page.locator(".tx-block").filter({ hasText: "Ironworks Gym" }).first();
  await row.locator("[data-tx-open]").click();
  const drawer = page.locator(".drawer");
  await drawer.getByRole("button", { name: "Split", exact: true }).click();
  await drawer.getByLabel("Line 1 amount").fill("10");
  await drawer.getByRole("button", { name: "Line 2 category" }).click();
  await page.locator(".menu-option", { hasText: "Groceries" }).first().click();
  await drawer.getByRole("button", { name: "Save split" }).click();
  await expect(drawer.locator("[data-split-lines]")).toContainText("Groceries");
  await page.keyboard.press("Escape");
  for (const [id, name, amount] of [
    ["groceries", "Groceries", "$120"],
    ["gym", "Gym", "$10"],
  ]) {
    await goTo(page, `/spending/category/${id}`);
    await expect(page.locator("main h1")).toHaveText(name);
    const line = page.locator("[data-category-transactions] [data-tx-id]", {
      hasText: "Ironworks Gym",
    });
    await expect(line).toHaveCount(1);
    await expect(line).toContainText(amount);
  }
});

test.describe("category panel edit and delete", () => {
  test("Edit opens the category form and saves a rename", async ({ page }) => {
    const { panel } = await openFromBreakdown(page);
    await panel.getByRole("button", { name: "Edit", exact: true }).click();
    const form = page.locator('aside[aria-label="Edit Groceries"]');
    await form.getByLabel("Name", { exact: true }).fill("Food at home");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("complementary", { name: "Food at home details" })).toBeVisible();
    await expect(page.locator(".toast")).toContainText("Saved Food at home");
  });

  test("on a phone the form sits above the full-screen panel", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { panel } = await openFromBreakdown(page);
    await panel.getByRole("button", { name: "Edit", exact: true }).click();
    const form = page.locator('aside[aria-label="Edit Groceries"]');
    await form.getByRole("button", { name: "Cancel" }).click();
    await expect(form).toHaveCount(0);
    await expect(panel).toBeVisible();
  });

  test("Delete asks where the transactions go, then moves them and removes the category", async ({
    page,
  }) => {
    const { panel } = await openFromBreakdown(page);
    await panel.getByRole("button", { name: "Delete", exact: true }).click();
    const step = panel.getByRole("region", { name: "Delete Groceries" });
    const confirm = step.getByRole("button", { name: "Delete" });
    await expect(confirm).toBeDisabled();
    await pick(page, "Move transactions to", "Restaurants");
    await confirm.click();
    await expect(page.locator(".obj-panel")).toHaveCount(0);
    await expect(page.locator(".toast")).toContainText("Deleted Groceries");
    await expect(page.locator('.breakdown li[data-category="Groceries"]')).toHaveCount(0);
    await page.locator(".toast-action").click();
    await expect(page.locator('.breakdown li[data-category="Groceries"]')).toHaveCount(1);
  });

  test("Cancel leaves the category as it was", async ({ page }) => {
    const { panel } = await openFromBreakdown(page);
    await panel.getByRole("button", { name: "Delete", exact: true }).click();
    await panel
      .getByRole("region", { name: "Delete Groceries" })
      .getByRole("button", {
        name: "Cancel",
      })
      .click();
    await expect(panel.getByRole("region", { name: "Delete Groceries" })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
  });

  test("the headline is 17px semibold and All transactions sits on the section heading line", async ({
    page,
  }) => {
    const { panel } = await openFromBreakdown(page);
    const value = panel.locator(".obj-figure .value");
    await expect(value).toHaveCSS("font-size", "17px");
    await expect(value).toHaveCSS("font-weight", "600");
    const link = panel.locator("[data-all-transactions]");
    await expect(link).toHaveCSS("font-size", "14px");
    const section = panel.getByRole("region", { name: "Transactions" });
    const head = await section.locator(".obj-section-head h2").boundingBox();
    const box = await link.boundingBox();
    const edge = await section.boundingBox();
    expect(
      Math.abs((box?.y ?? 0) + (box?.height ?? 0) - (head?.y ?? 0) - (head?.height ?? 0)),
    ).toBeLessThan(8);
    expect(
      Math.abs((box?.x ?? 0) + (box?.width ?? 0) - (edge?.x ?? 0) - (edge?.width ?? 0)),
    ).toBeLessThan(2);
  });
});

const LABEL_PX = 12;

const layouts = [
  { name: "chromium 1280x800", browserName: "chromium", width: 1280, height: 800 },
  { name: "webkit 390x844", browserName: "webkit", width: 390, height: 844 },
] as const;

for (const layout of layouts) {
  test.describe(`category panel type and rows at ${layout.name}`, () => {
    let browser: Browser;
    let page: Page;
    test.beforeAll(async ({ baseURL }) => {
      browser = await (layout.browserName === "webkit" ? webkit : chromium).launch();
      const context = await browser.newContext({
        baseURL: baseURL ?? "",
        viewport: { width: layout.width, height: layout.height },
        reducedMotion: "reduce",
      });
      page = await context.newPage();
    });
    test.afterAll(async () => {
      await browser.close();
    });

    test("section titles and day headers use the small label size", async () => {
      const { panel } = await openFromBreakdown(page);
      await expect(
        panel.locator("[data-category-transactions] [data-tx-id]").first(),
      ).toBeVisible();
      const sizes = await panel
        .locator(".obj-section h2, [data-category-transactions] .day-head")
        .evaluateAll((els) =>
          els.map((el) => ({
            text: el.textContent?.trim() ?? "",
            size: Number.parseFloat(getComputedStyle(el).fontSize),
          })),
        );
      expect(sizes.length).toBeGreaterThan(3);
      for (const s of sizes) {
        expect(s.size, `${s.text} font-size`).toBeLessThanOrEqual(17);
        expect(s.size, `${s.text} font-size`).toBe(LABEL_PX);
      }
      const nameSize = await panel
        .locator(".obj-name h2")
        .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
      expect(nameSize).toBe(layout.width > 640 ? 24 : 20);
    });

    test("transaction rows show name left and amount right, nothing clipped", async () => {
      const { panel } = await openFromBreakdown(page);
      const rows = panel.locator("[data-category-transactions] [data-tx-id]");
      await expect(rows.first()).toBeVisible();
      const result = await panel.evaluate((el) => {
        const drawer = el.closest(".drawer") as HTMLElement;
        const view = drawer.getBoundingClientRect();
        const out: string[] = [];
        const rows = el.querySelectorAll<HTMLElement>("[data-category-transactions] [data-tx-id]");
        for (const row of rows) {
          const r = row.getBoundingClientRect();
          const name = row.querySelector<HTMLElement>(".merchant-name")?.getBoundingClientRect();
          const amount = row.querySelector<HTMLElement>(".num.r")?.getBoundingClientRect();
          const id = row.dataset.txId;
          if (!name || !amount) {
            out.push(`${id}: missing name or amount`);
            continue;
          }
          const inside = (b: DOMRect) =>
            b.left >= r.left - 1 &&
            b.right <= r.right + 1 &&
            b.left >= view.left - 1 &&
            b.right <= view.right + 1;
          if (!inside(name)) out.push(`${id}: name outside row/panel`);
          if (!inside(amount)) out.push(`${id}: amount outside row/panel`);
          if (amount.left < name.left) out.push(`${id}: amount not right of name`);
          if (name.left - r.left > 80) out.push(`${id}: name starts at ${name.left - r.left}`);
          if (r.right - amount.right > 40)
            out.push(`${id}: amount ${r.right - amount.right} from edge`);
        }
        return { out, scroll: drawer.scrollWidth - drawer.clientWidth, n: rows.length };
      });
      expect(result.n).toBeGreaterThan(0);
      expect(result.out).toEqual([]);
      expect(result.scroll).toBeLessThanOrEqual(0);
    });
  });
}

test("the All transactions link is a 44px tap target at 390", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const { panel } = await openFromBreakdown(page);
  const link = panel.locator(".obj-all");
  await link.scrollIntoViewIfNeeded();
  const box = await link.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await context.close();
});
