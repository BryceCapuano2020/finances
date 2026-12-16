import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ reducedMotion: "reduce" });

const shot = (name: string) => `/private/tmp/claude-501/s/004903207650/scratchpad/c-${name}.png`;

const merchantPanel = (page: Page) =>
  page.getByRole("complementary", { name: "Corner Market details" });

const openMerchantFromTransaction = async (page: Page) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-main", { hasText: "Corner Market" }).first().click();
  await page.locator("[data-open-merchant]").click();
  await expect(merchantPanel(page)).toBeVisible();
};

test("the merchant opens from a transaction, expands to a page and Back returns to the panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMerchantFromTransaction(page);
  const panel = merchantPanel(page);
  const head = await panel.locator(".obj-head").boundingBox();
  expect(head?.y).toBeGreaterThanOrEqual(0);
  expect(await panel.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(panel.getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
  await expect(panel.locator(".obj-figure .label")).toHaveText("Spent this month");
  await expect(panel.locator(".obj-figure .value")).toHaveText(/^\$\d/);
  await expect(panel.locator(".obj-figure .value")).not.toContainText("-");
  await expect(panel.locator(".obj-figure .compare-chip")).toBeVisible();
  await expect(panel.locator(".year-bar")).toHaveCount(12);
  await expect(panel.locator(".year-bar.current")).toHaveCount(1);
  await expect(panel.locator(".year-bar.selected")).toHaveCount(0);
  const outline = await panel
    .locator(".year-bar.current .year-plot")
    .evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).toBe("none");
  const plot = await panel.locator(".year-bar.current .year-plot").boundingBox();
  const proj = await panel.getByTestId("current-month-outline").boundingBox();
  expect((proj?.y ?? 0) + (proj?.height ?? 0)).toBeCloseTo((plot?.y ?? 0) + (plot?.height ?? 0), 0);
  expect(proj?.height ?? 0).toBeLessThanOrEqual((plot?.height ?? 0) + 0.5);
  await expect(panel.locator(".year-avg")).toHaveCount(1);
  await expect(panel.locator("[data-prop='Category'] [data-rule-link]")).toHaveCount(1);
  await expect(panel.getByText("Always")).toHaveCount(0);
  await expect(panel.getByText("Matches")).toHaveCount(0);
  await expect(panel.locator("[data-payback]")).toHaveCount(1);
  await expect(panel.locator("[data-tx-link]")).toHaveCount(1);
  await expect(panel.locator(".obj-history li").first()).not.toContainText("Corner Market");
  await expect(panel.locator("[data-actor='rule']")).toHaveCount(1);
  await panel.locator(".year-bar").nth(2).hover();
  await expect(panel.locator(".obj-figure .label")).toHaveText("Mar 2030");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await panel.locator(".obj-head").hover();
  await panel.locator(".year-bar").nth(4).focus();
  await expect(panel.locator(".obj-figure .label")).toHaveText("May 2030");
  await panel.locator(".year-bar").nth(4).blur();
  await expect(panel.locator(".obj-figure .label")).toHaveText("Spent this month");
  await panel.getByRole("button", { name: "Weekly rhythm" }).click();
  await expect(panel.locator(".year-bar")).toHaveCount(7);
  await panel.getByRole("button", { name: "Monthly trend" }).click();
  await expect(panel.locator(".year-bar")).toHaveCount(12);
  await page.screenshot({ path: shot("merchant-panel-1440"), animations: "disabled" });
  await panel.getByRole("link", { name: "Open as page" }).click();
  await expect(page).toHaveURL(/#\/spending\/merchant\/Corner%20Market$/);
  await expect(page.locator("main h1")).toHaveText("Corner Market");
  await expect(page.locator(".year-bar")).toHaveCount(12);
  await expect(page.locator("[data-tx-link]")).toHaveCount(0);
  await expect(page.getByRole("complementary")).toHaveCount(0);
  const chart = await page.locator(".obj-chart-wrap").boundingBox();
  const props = await page.locator(".obj-props").boundingBox();
  expect(chart && props && chart.x + chart.width <= props.x).toBe(true);
  await page.screenshot({
    path: shot("merchant-full-1440"),
    animations: "disabled",
    fullPage: true,
  });
  await page.goBack();
  await expect(merchantPanel(page)).toBeVisible();
});

test("a merchant page loads from its own URL without This visit", async ({ page }) => {
  await openDemo(page, "/spending/merchant/Corner%20Market");
  await expect(page.locator("main h1")).toHaveText("Corner Market");
  await expect(page.locator(".obj-figure .label")).toHaveText("Spent this month");
  await expect(page.getByText("This visit")).toHaveCount(0);
  await page.getByRole("link", { name: "Transactions" }).first().click();
  await expect(page).toHaveURL(/#\/spending\/transactions$/);
});

test("a merchant history row undoes its change", async ({ page }) => {
  await openMerchantFromTransaction(page);
  const panel = merchantPanel(page);
  const row = panel.locator(".obj-history li").first();
  await row.hover();
  await row.getByRole("button", { name: /^Undo/ }).click();
  await expect(panel.locator(".obj-history li.undone")).toHaveCount(1);
});

test("the overlay panel dims the page and a click on the dim closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMerchantFromTransaction(page);
  const scrim = page.locator(".drawer-scrim");
  await expect(scrim).toBeVisible();
  await scrim.click({ position: { x: 20, y: 400 } });
  await expect(merchantPanel(page)).toHaveCount(0);
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the figure counts up to its value and the panel expands through the page switch", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openMerchantFromTransaction(page);
    const panel = merchantPanel(page);
    const value = await panel.locator(".obj-figure .value").innerText();
    await expect(panel.locator(".obj-figure .value")).toHaveText(/^\$\d/);
    await panel.getByRole("link", { name: "Open as page" }).click();
    await expect(page).toHaveURL(/#\/spending\/merchant\/Corner%20Market$/);
    await expect(page.locator("main h1")).toHaveText("Corner Market");
    await expect(page.locator(".obj-figure .value")).toHaveText(value);
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true });

  test("the merchant panel is a full-screen sheet with display-only bars", async ({ page }) => {
    await openMerchantFromTransaction(page);
    const box = await merchantPanel(page).boundingBox();
    expect(box?.width).toBe(375);
    expect(box?.height).toBeGreaterThanOrEqual(790);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
    await expect(page.locator(".year-bar")).toHaveCount(12);
    await expect(page.locator("button.year-bar")).toHaveCount(0);
    expect((await merchantPanel(page).locator(".obj-name h2").boundingBox())?.height).toBeLessThan(
      30,
    );
    const last = await page.locator(".year-bar").last().boundingBox();
    expect((last?.x ?? 0) + (last?.width ?? 0)).toBeLessThanOrEqual(375);
    await page.screenshot({ path: shot("merchant-375"), animations: "disabled" });
  });
});

test("a merchant page titles the tab with the merchant and its history has no bank feed rows", async ({
  page,
}) => {
  await openDemo(page, "/spending/merchant/Corner%20Market");
  await expect(page).toHaveTitle("Corner Market | Spending | Ingot");
  await expect(page.getByText("Bank feed")).toHaveCount(0);
  await expect(page.getByText(/\b0 updated/)).toHaveCount(0);
});
