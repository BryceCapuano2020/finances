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

const goalPanel = (page: Page, name: string) =>
  page.getByRole("complementary", { name: `${name} details` });

const openGoal = async (page: Page, name: string) => {
  await openDemo(page, "/plan/goals");
  await page.getByRole("button", { name }).click();
  await expect(goalPanel(page, name)).toBeVisible();
};

test("goal cards have no Edit or Delete text", async ({ page }) => {
  await openDemo(page, "/plan/goals");
  await expect(page.locator(".goal-card").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Edit|Delete)$/ })).toHaveCount(0);
});

test("a goal target is edited in place and Undo restores it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGoal(page, "Emergency fund");
  const panel = goalPanel(page, "Emergency fund");
  const target = panel.locator("[data-prop='Target']");
  await expect(target).toContainText("$24,000");
  await target.hover();
  await target.getByRole("button", { name: "Edit target" }).click();
  await target.getByRole("textbox", { name: "target" }).fill("30000");
  await target.getByRole("textbox", { name: "target" }).press("Enter");
  await expect(target).toContainText("$30,000");
  const toast = page.getByRole("status");
  await expect(toast).toContainText("Target saved");
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(target).toContainText("$24,000");
});

test("a goal is deleted from its panel and Undo brings it back", async ({ page }) => {
  await openGoal(page, "Trip fund");
  await goalPanel(page, "Trip fund").getByRole("button", { name: "Delete" }).click();
  await expect(goalPanel(page, "Trip fund")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Trip fund" })).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Trip fund" })).toBeVisible();
});

test("escape cancels an inline edit without closing the panel", async ({ page }) => {
  await openGoal(page, "Emergency fund");
  const panel = goalPanel(page, "Emergency fund");
  const name = panel.locator(".obj-head [data-prop='Name']");
  await name.getByRole("button", { name: "Edit name" }).focus();
  await name.getByRole("button", { name: "Edit name" }).press("Enter");
  await name.getByRole("textbox", { name: "name" }).press("Escape");
  await expect(name.getByRole("textbox")).toHaveCount(0);
  await expect(panel).toBeVisible();
});

test("a goal without a target month shows no pace chip, no shading and a gold bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGoal(page, "Emergency fund");
  const panel = goalPanel(page, "Emergency fund");
  await expect(panel.locator(".obj-chart")).toHaveAttribute("data-status", "none");
  await expect(panel.locator(".obj-figure .compare-chip")).toHaveCount(0);
  await expect(panel.locator(".obj-shade")).toHaveCount(0);
  await expect(panel.locator("[data-prop='Target month'] .obj-empty")).toBeVisible();
  await expect(panel.locator(".obj-axis span").first()).toHaveText("Jan 2030");
  await expect(panel.locator(".obj-history li")).toHaveCount(3);
  await panel.getByRole("button", { name: "Show all" }).click();
  await expect(panel.locator(".obj-history li")).toHaveCount(13);
  await page.keyboard.press("Escape");
  await expect(
    page.locator(".goal-card", { hasText: "Emergency fund" }).locator(".fill"),
  ).toHaveClass(/accent/);
  await expect(page.locator(".goal-card", { hasText: "New laptop" }).locator(".fill")).toHaveClass(
    /good/,
  );
});

test("the goal chart colour follows the pace, the card bar agrees, and no status word shows", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGoal(page, "Trip fund");
  const panel = goalPanel(page, "Trip fund");
  const behind = panel.locator(".obj-chart");
  await expect(behind).toHaveAttribute("data-status", "behind");
  await expect(behind.getByRole("slider", { name: /behind the planned pace/ })).toBeVisible();
  await expect(panel).not.toContainText(/behind|ahead|late/i);
  await expect(panel.locator(".obj-figure .compare-chip")).toHaveClass(/caution/);
  await expect(panel.locator("[data-testid='goal-target']")).toBeVisible();
  await expect(panel.locator(".obj-shade")).toHaveCount(1);
  const paceBox = await panel.locator(".obj-pace").boundingBox();
  const dotBox = await panel.getByTestId("goal-target").boundingBox();
  expect((paceBox?.x ?? 0) + (paceBox?.width ?? 0)).toBeGreaterThan((dotBox?.x ?? 0) - 6);
  const line = behind.locator(".obj-saved-line");
  expect(await line.evaluate((el) => getComputedStyle(el).stroke)).toBe("rgb(194, 65, 12)");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await openGoal(page, "Trip fund");
  await expect(goalPanel(page, "Trip fund")).toHaveCSS("outline-style", "none");
  const story = await page
    .locator(".goal-card", { hasText: "Trip fund" })
    .locator(".row-between", { hasText: "Projected" })
    .locator(".num")
    .innerText();
  await expect(
    page.locator(".goal-card", { hasText: "Trip fund" }).locator(".goal-late"),
  ).toHaveCount(1);
  await expect(goalPanel(page, "Trip fund").locator(".obj-axis span").last()).toHaveText(
    story.trim().replace(/^Late\s*/, ""),
  );
  await page.keyboard.press("Escape");
  const card = page.locator(".goal-card", { hasText: "Trip fund" }).locator(".fill");
  await expect(card).toHaveClass(/warn/);
  await openGoal(page, "Trip fund");
  await page.screenshot({ path: shot("goal-behind-1440"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(
    page.locator(".goal-card", { hasText: "Down payment" }).locator(".fill"),
  ).toHaveClass(/good/);
  await openGoal(page, "Down payment");
  await expect(goalPanel(page, "Down payment")).toHaveCSS("opacity", "1");
  const ahead = goalPanel(page, "Down payment").locator(".obj-chart");
  await expect(ahead).toHaveAttribute("data-status", "ahead");
  await expect(goalPanel(page, "Down payment").locator(".obj-axis span").last()).toHaveText(
    "Mar 2033",
  );
  await expect(goalPanel(page, "Down payment").getByTestId("goal-target")).toBeVisible();
  await expect(goalPanel(page, "Down payment").locator(".obj-figure .compare-chip")).toHaveClass(
    /pos/,
  );
  expect(await ahead.locator(".obj-saved-line").evaluate((el) => getComputedStyle(el).stroke)).toBe(
    "rgb(31, 122, 82)",
  );
  await page.screenshot({ path: shot("goal-ahead-1440"), animations: "disabled" });
});

test("the overlay panel dims the page and a click on the dim closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGoal(page, "Emergency fund");
  const scrim = page.locator(".drawer-scrim");
  await expect(scrim).toBeVisible();
  await scrim.click({ position: { x: 20, y: 400 } });
  await expect(goalPanel(page, "Emergency fund")).toHaveCount(0);
});

test("hovering the goal line swaps the header figure and it returns on leave", async ({ page }) => {
  await openGoal(page, "Emergency fund");
  const panel = goalPanel(page, "Emergency fund");
  const label = panel.locator(".obj-figure .label");
  const value = panel.locator(".obj-figure .value");
  const before = await value.innerText();
  const box = await panel.locator(".obj-saved").boundingBox();
  await page.mouse.move((box?.x ?? 0) + 20, (box?.y ?? 0) + 40);
  await expect(label).toHaveText(/^[A-Z][a-z]{2} 2030$/);
  await expect(value).not.toHaveText(before);
  await panel.locator(".obj-head").hover();
  await expect(label).toHaveText("Saved");
  await expect(value).toHaveText(before);
});

test("the goal expands to its own two column page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGoal(page, "Down payment");
  await goalPanel(page, "Down payment").getByRole("link", { name: "Open as page" }).click();
  await expect(page).toHaveURL(/#\/plan\/goals\/g3$/);
  await expect(page.locator("main h1")).toHaveText("Down payment");
  const chart = await page.locator(".obj-chart-wrap").boundingBox();
  const props = await page.locator(".obj-props").boundingBox();
  expect(chart && props && chart.x + chart.width <= props.x).toBe(true);
  await page.screenshot({ path: shot("goal-full-1440"), animations: "disabled", fullPage: true });
  await page.goBack();
  await expect(goalPanel(page, "Down payment")).toBeVisible();
});

test("the goal name and saved amount edit in the header, and the rows do not repeat them", async ({
  page,
}) => {
  await openGoal(page, "Emergency fund");
  const panel = goalPanel(page, "Emergency fund");
  await expect(
    panel.locator(".obj-prop [data-prop='Name'], .obj-prop [data-prop='Saved']"),
  ).toHaveCount(0);
  const saved = panel.locator(".obj-figure [data-prop='Saved']");
  await saved.hover();
  await saved.getByRole("button", { name: "Edit saved" }).click();
  await saved.getByRole("textbox", { name: "saved" }).fill("17000");
  await saved.getByRole("textbox", { name: "saved" }).press("Enter");
  await expect(saved).toContainText("$17,000");
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(saved).toContainText("$16,800");
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the figure counts up to its value and the panel expands through the page switch", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openGoal(page, "Down payment");
    const panel = goalPanel(page, "Down payment");
    await expect(panel.locator(".obj-figure .value")).toHaveText("$19,500");
    await panel.getByRole("link", { name: "Open as page" }).click();
    await expect(page).toHaveURL(/#\/plan\/goals\/g3$/);
    await expect(page.locator("main h1")).toHaveText("Down payment");
    await expect(page.locator(".obj-figure .value")).toHaveText("$19,500");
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

  test("a long press shows the edit control on a goal property", async ({ page }) => {
    await openGoal(page, "Emergency fund");
    expect(
      (await goalPanel(page, "Emergency fund").locator(".obj-name h2").boundingBox())?.height,
    ).toBeLessThan(30);
    const target = goalPanel(page, "Emergency fund").locator("[data-prop='Target']");
    const edit = target.getByRole("button", { name: "Edit target" });
    await expect(edit).toHaveCSS("opacity", "0");
    await target.dispatchEvent("pointerdown", { pointerType: "touch" });
    await expect(target).toHaveAttribute("data-armed", "true");
    await expect(edit).toHaveCSS("opacity", "1");
    await page.screenshot({ path: shot("goal-375"), animations: "disabled" });
  });
});

test("the whole goal card opens the goal and the tab title names it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, "/plan/goals");
  const value = await page
    .locator(".goal-card", { hasText: "Emergency fund" })
    .locator(".value")
    .boundingBox();
  await page.mouse.click((value?.x ?? 0) + 4, (value?.y ?? 0) + 4);
  await expect(goalPanel(page, "Emergency fund")).toBeVisible();
  await goalPanel(page, "Emergency fund").getByRole("link", { name: "Open as page" }).click();
  await expect(page).toHaveTitle("Emergency fund | Plan | Ingot");
});

test("a merchant page titles the tab with the merchant and its history has no bank feed rows", async ({
  page,
}) => {
  await openDemo(page, "/spending/merchant/Corner%20Market");
  await expect(page).toHaveTitle("Corner Market | Spending | Ingot");
  await expect(page.getByText("Bank feed")).toHaveCount(0);
  await expect(page.getByText(/\b0 updated/)).toHaveCount(0);
});
