import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const shot = (name: string) => `/private/tmp/claude-501/s/004903207650/scratchpad/c-${name}.png`;

const openMerchantFromTransaction = async (page: Page) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-main", { hasText: "Corner Market" }).first().click();
  await page.locator("[data-open-merchant]").click();
  await expect(page.getByRole("complementary", { name: "Corner Market details" })).toBeVisible();
};

test("the merchant opens from a transaction, expands to a page and Back returns to the panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMerchantFromTransaction(page);
  const panel = page.getByRole("complementary", { name: "Corner Market details" });
  const head = await panel.locator(".obj-head").boundingBox();
  expect(head?.y).toBeGreaterThanOrEqual(0);
  expect(await panel.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(panel.getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
  await expect(panel.locator(".obj-figure .label")).toHaveText("Spent this month");
  await expect(panel.locator(".obj-figure .value")).toHaveText(/^\$\d/);
  await expect(panel.locator(".obj-figure .value")).not.toContainText("-");
  await expect(panel.locator(".obj-bar")).toHaveCount(12);
  await panel.locator(".obj-bar").nth(2).hover();
  await expect(page.getByRole("tooltip")).toHaveText(/^Mar 2030 \$\d/);
  await panel.locator(".obj-bar").nth(4).focus();
  await expect(page.getByRole("tooltip")).toHaveText(/^May 2030 \$\d/);
  await expect(panel.locator(".obj-history li").first()).not.toContainText("Corner Market");
  await panel.getByRole("button", { name: "Weekly rhythm" }).click();
  await expect(panel.locator(".obj-bar")).toHaveCount(7);
  await panel.getByRole("button", { name: "Monthly trend" }).click();
  await expect(panel.locator(".obj-bar")).toHaveCount(12);
  await expect(panel.locator("[data-rule-link]")).toHaveCount(1);
  await expect(panel.locator("[data-prop='Name'], [data-prop='Logo']")).toHaveCount(1);
  await expect(panel.locator("[data-prop='Name'] .obj-edit")).toHaveCount(0);
  await expect(panel.locator("[data-rule-link]").first()).toContainText("Groceries");
  await expect(panel.locator("[data-payback]")).toHaveCount(1);
  await expect(panel.locator("[data-tx-link]")).toHaveCount(1);
  await expect(panel.locator(".obj-history li").first()).toBeVisible();
  await page.screenshot({ path: shot("merchant-panel-1440"), animations: "disabled" });
  await panel.getByRole("link", { name: "Open as page" }).click();
  await expect(page).toHaveURL(/#\/spending\/merchant\/Corner%20Market$/);
  await expect(page.locator("main h1")).toHaveText("Corner Market");
  await expect(page.locator(".obj-bar")).toHaveCount(12);
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await page.screenshot({
    path: shot("merchant-full-1440"),
    animations: "disabled",
    fullPage: true,
  });
  await page.goBack();
  await expect(page.getByRole("complementary", { name: "Corner Market details" })).toBeVisible();
});

test("a merchant page loads from its own URL", async ({ page }) => {
  await openDemo(page, "/spending/merchant/Corner%20Market");
  await expect(page.locator("main h1")).toHaveText("Corner Market");
  await expect(page.locator(".obj-figure .label")).toHaveText("Spent this month");
  await page.getByRole("link", { name: "Transactions" }).first().click();
  await expect(page).toHaveURL(/#\/spending\/transactions$/);
});

test("a merchant history row undoes its change", async ({ page }) => {
  await openMerchantFromTransaction(page);
  const panel = page.getByRole("complementary", { name: "Corner Market details" });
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

test("the goal chart colour follows the pace and carries no status word", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGoal(page, "Emergency fund");
  const behind = goalPanel(page, "Emergency fund").locator(".obj-chart");
  await expect(behind).toHaveAttribute("data-status", "behind");
  await expect(behind.getByRole("img", { name: /behind the planned pace/ })).toBeVisible();
  await expect(goalPanel(page, "Emergency fund")).not.toContainText(/behind|ahead|late/i);
  await expect(behind.locator(".obj-axis span")).toHaveText(["Jan 2030", "Dec 2030"]);
  await expect(goalPanel(page, "Emergency fund")).toHaveCSS("opacity", "1");
  await expect(
    goalPanel(page, "Emergency fund").locator(".obj-history li").first(),
  ).not.toContainText("Goal Emergency");
  const line = behind.locator(".obj-saved-line");
  expect(await line.evaluate((el) => getComputedStyle(el).stroke)).toBe("rgb(194, 65, 12)");
  await page.screenshot({ path: shot("goal-behind-1440"), animations: "disabled" });
  await openGoal(page, "Down payment");
  await expect(goalPanel(page, "Down payment")).toHaveCSS("opacity", "1");
  const ahead = goalPanel(page, "Down payment").locator(".obj-chart");
  await expect(ahead).toHaveAttribute("data-status", "ahead");
  expect(await ahead.locator(".obj-saved-line").evaluate((el) => getComputedStyle(el).stroke)).toBe(
    "rgb(31, 122, 82)",
  );
  await page.screenshot({ path: shot("goal-ahead-1440"), animations: "disabled" });
});

test("the goal expands to its own URL", async ({ page }) => {
  await openGoal(page, "Down payment");
  await goalPanel(page, "Down payment").getByRole("link", { name: "Open as page" }).click();
  await expect(page).toHaveURL(/#\/plan\/goals\/g3$/);
  await expect(page.locator("main h1")).toHaveText("Down payment");
  await page.goBack();
  await expect(goalPanel(page, "Down payment")).toBeVisible();
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 800 }, hasTouch: true });

  test("the merchant panel is a full-screen sheet", async ({ page }) => {
    await openMerchantFromTransaction(page);
    const box = await page
      .getByRole("complementary", { name: "Corner Market details" })
      .boundingBox();
    expect(box?.width).toBe(375);
    expect(box?.height).toBeGreaterThanOrEqual(790);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
    await expect(page.locator(".obj-bar")).toHaveCount(12);
    await expect(page.locator("button.obj-bar")).toHaveCount(0);
    const last = await page.locator(".obj-bar").last().boundingBox();
    const fill = await page.locator(".obj-bar-fill").nth(2).boundingBox();
    const bars = await page.locator(".obj-bars").boundingBox();
    expect((fill?.y ?? 0) + (fill?.height ?? 0)).toBeGreaterThan(
      (bars?.y ?? 0) + (bars?.height ?? 0) - 24,
    );
    expect((last?.x ?? 0) + (last?.width ?? 0)).toBeLessThanOrEqual(375);
    expect((await page.locator(".obj-bar-fill").first().boundingBox())?.width).toBeGreaterThan(10);
    await page.screenshot({ path: shot("merchant-375"), animations: "disabled" });
  });

  test("a long press shows the edit control on a goal property", async ({ page }) => {
    await openGoal(page, "Emergency fund");
    const target = goalPanel(page, "Emergency fund").locator("[data-prop='Target']");
    const edit = target.getByRole("button", { name: "Edit target" });
    await expect(edit).toHaveCSS("opacity", "0");
    await target.dispatchEvent("pointerdown", { pointerType: "touch" });
    await expect(target).toHaveAttribute("data-armed", "true");
    await expect(edit).toHaveCSS("opacity", "1");
    await page.screenshot({ path: shot("goal-375"), animations: "disabled" });
  });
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
