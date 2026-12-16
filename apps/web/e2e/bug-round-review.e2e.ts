import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const card = (page: Page) => page.locator(".rv-card").first();
const done = (page: Page) => page.locator(".rv-progress .done");
const segments = (page: Page) => page.locator(".rv-progress span");
const remaining = async (page: Page) =>
  Number((await page.locator(".rv-count strong").innerText()).trim());

const reach = async (page: Page, wanted: (p: Page) => Promise<boolean>) => {
  for (let i = 0; i < 40 && !(await wanted(page)); i++) await page.keyboard.press("j");
};
const isRefund = (page: Page) =>
  card(page)
    .locator(".chip", { hasText: "Refund" })
    .count()
    .then((n) => n > 0);

const centre = async (page: Page, name: RegExp) => {
  const box = await card(page).getByRole("button", { name }).boundingBox();
  return box ? [Math.round(box.x), Math.round(box.y)] : [];
};

test.describe("review bug round", () => {
  test.beforeEach(async ({ page }) => openDemo(page, "/review"));

  test("six fast keys give six actions", async ({ page }) => {
    for (let i = 0; i < 6; i++) await page.keyboard.press("x");
    await expect(done(page)).toHaveCount(6);
  });

  test("action buttons keep their place on refund and review cards", async ({ page }) => {
    expect(await isRefund(page)).toBe(true);
    const onRefund = [await centre(page, /Confirm/), await centre(page, /Exclude/)];
    await reach(page, async (p) => !(await isRefund(p)));
    expect(await isRefund(page)).toBe(false);
    expect([await centre(page, /Confirm/), await centre(page, /Exclude/)]).toEqual(onRefund);
  });

  test("two Undo clicks from the empty state stay in Review and nothing moves", async ({
    page,
  }) => {
    const total = await segments(page).count();
    for (let i = 0; i < total; i++) await page.keyboard.press("x");
    await expect(page.locator(".rv-done")).toBeVisible();
    const undo = page.locator(".rv-foot").getByRole("button", { name: /Undo/ });
    const before = await undo.boundingBox();
    await undo.click();
    await expect(card(page).locator("h2")).toBeVisible();
    expect(await undo.boundingBox()).toEqual(before);
    await undo.click();
    await expect(done(page)).toHaveCount(total - 2);
    expect(page.url()).toContain("/review");
  });

  test("leaving Review and coming back keeps progress and Undo", async ({ page }) => {
    const total = await segments(page).count();
    await page.keyboard.press("x");
    await page.keyboard.press("x");
    await expect(done(page)).toHaveCount(2);
    await goTo(page, "/budget");
    await goTo(page, "/review");
    await expect(page.locator("main h1")).toHaveText("Review");
    await expect(segments(page)).toHaveCount(total);
    await expect(done(page)).toHaveCount(2);
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(done(page)).toHaveCount(1);
  });

  test("after picking a category focus is on the next card's Confirm", async ({ page }) => {
    await reach(
      page,
      async (p) => (await card(p).locator(".rv-pick.on").count()) === 0 && !(await isRefund(p)),
    );
    await page.keyboard.press("o");
    await page.keyboard.press("Enter");
    await expect(page.locator(".rv-pop")).toHaveCount(0);
    await expect(page.locator(":focus")).toContainText("Confirm");
  });

  test("a rule on a covered merchant says how many it changed and Undo reverts all", async ({
    page,
  }) => {
    await reach(
      page,
      async (p) =>
        (await card(p).locator("h2").innerText()).includes("Bluebird Coffee") &&
        (await card(p).locator(".rv-pick.on").count()) > 0,
    );
    const before = await remaining(page);
    await page.keyboard.press("r");
    const toast = await page.locator(".toast").innerText();
    const extra = Number(toast.match(/(\d+) updated/)?.[1] ?? 0);
    expect(await remaining(page)).toBe(before - 1 - extra);
    expect(extra).toBeGreaterThan(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => remaining(page)).toBe(before);
  });

  test("jumping ahead leaves the skipped item reachable with Previous", async ({ page }) => {
    const skipped = await card(page).locator("h2").innerText();
    await page.locator(".rv-next .rv-queue-row").nth(1).click();
    await expect(card(page).locator("h2")).not.toHaveText(skipped);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(card(page).locator("h2")).toHaveText(skipped);
  });

  test("the empty state disables Previous", async ({ page }) => {
    const total = await segments(page).count();
    for (let i = 0; i < total; i++) await page.keyboard.press("x");
    await expect(page.locator(".rv-done")).toBeVisible();
    await expect(page.getByRole("button", { name: /Previous/ })).toBeDisabled();
  });
});

const footerClearOfToast = async (page: Page, height: number) => {
  for (let i = 0; i < 4; i++) await page.keyboard.press("x");
  await expect(done(page)).toHaveCount(4);
  const foot = await page.locator(".rv-foot").boundingBox();
  const toast = await page.locator(".toast").boundingBox();
  if (!foot || !toast) throw new Error("footer or toast missing");
  expect(foot.y + foot.height).toBeLessThanOrEqual(height);
  expect(foot.y + foot.height <= toast.y || foot.y >= toast.y + toast.height).toBe(true);
};

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
] as const) {
  test(`footer stays in view and clear of the toast at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openDemo(page, "/review");
    await footerClearOfToast(page, height);
  });
}

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });

  test("keycaps are hidden", async ({ page }) => {
    await openDemo(page, "/review");
    await expect(page.locator(".rv-key").first()).toBeHidden();
  });

  test("footer stays in view and clear of the toast at 375", async ({ page }) => {
    await openDemo(page, "/review");
    await footerClearOfToast(page, 812);
  });
});
