import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const count = (page: Page) => page.locator(".rv-count");
const card = (page: Page) => page.locator(".rv-card").first();
const merchant = (page: Page) => card(page).locator("h2");
const done = (page: Page) => page.locator(".rv-progress .done");

const gotoReview = async (page: Page) => {
  while (!(await card(page).locator(".rv-pick.on").count())) {
    await page.keyboard.press("j");
  }
};

test.describe("review inbox keys", () => {
  test.beforeEach(async ({ page }) => {
    await openDemo(page, "/review");
    await expect(merchant(page)).toBeVisible();
  });

  test("shows the heading, count, progress and next queue", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Review", level: 1 })).toBeVisible();
    await expect(count(page)).toHaveText(/\d+ to review/);
    await expect(page.locator(".rv-progress span").first()).toBeVisible();
    await expect(page.locator(".rv-next .rv-queue-row").first()).toBeVisible();
  });

  test("e confirms and advances", async ({ page }) => {
    const first = await merchant(page).innerText();
    await page.keyboard.press("e");
    await expect(done(page)).toHaveCount(1);
    await expect(count(page)).toHaveText(/\d+ to review/);
    await expect(merchant(page)).not.toHaveText(first);
  });

  test("a number key picks that category", async ({ page }) => {
    await gotoReview(page);
    await page.keyboard.press("2");
    await expect(done(page)).toHaveCount(1);
    await page.keyboard.press("k");
    await expect(card(page).locator(".rv-pick.on")).toContainText(/\w/);
  });

  test("o opens the full picker and enter applies", async ({ page }) => {
    await gotoReview(page);
    await page.keyboard.press("o");
    await expect(page.getByRole("dialog", { name: "Pick a category" })).toBeVisible();
    await page.keyboard.type("Gym");
    await page.keyboard.press("Enter");
    await expect(done(page)).toHaveCount(1);
  });

  test("x excludes from spending", async ({ page }) => {
    await gotoReview(page);
    await page.keyboard.press("x");
    await expect(done(page)).toHaveCount(1);
  });

  test("r creates a rule and counts it done", async ({ page }) => {
    await gotoReview(page);
    await page.keyboard.press("r");
    await expect(done(page).first()).toBeVisible();
  });

  test("j and k move without acting", async ({ page }) => {
    const first = await merchant(page).innerText();
    await page.keyboard.press("j");
    await expect(merchant(page)).not.toHaveText(first);
    await page.keyboard.press("k");
    await expect(merchant(page)).toHaveText(first);
    await expect(done(page)).toHaveCount(0);
  });

  test("command z undoes the last action", async ({ page }) => {
    await gotoReview(page);
    const first = await merchant(page).innerText();
    await page.keyboard.press("e");
    await expect(done(page)).toHaveCount(1);
    await page.keyboard.press("Meta+z");
    await expect(done(page)).toHaveCount(0);
    await expect(merchant(page)).toHaveText(first);
  });

  test("keys are ignored while the search input has focus", async ({ page }) => {
    await page.keyboard.press("Meta+k");
    await page.getByRole("dialog", { name: "Search" }).getByRole("combobox").fill("e");
    await page.keyboard.press("e");
    await expect(done(page)).toHaveCount(0);
  });
});

test.describe("review inbox mouse", () => {
  test.beforeEach(async ({ page }) => openDemo(page, "/review"));

  test("buttons act and every target is at least 44px", async ({ page }) => {
    await gotoReview(page);
    const buttons = page.locator(".rv button");
    const n = await buttons.count();
    for (let i = 0; i < n; i++) {
      const box = await buttons.nth(i).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(43.9);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(43.9);
    }
    await card(page)
      .getByRole("button", { name: /Confirm/ })
      .click();
    await expect(done(page)).toHaveCount(1);
    await page.waitForTimeout(450);
    await card(page)
      .getByRole("button", { name: /Exclude/ })
      .click();
    await expect(done(page)).toHaveCount(2);
    await page.locator(".rv-foot").getByRole("button", { name: /Undo/ }).click();
    await expect(done(page)).toHaveCount(1);
  });

  test("clicking a queue row jumps to it", async ({ page }) => {
    const row = page.locator(".rv-next .rv-queue-row").first();
    const name = await row.locator(".rv-name").innerText();
    await row.click();
    await expect(card(page).locator("h2")).toHaveText(name);
  });
});

test.describe("review inbox insights", () => {
  test("lists insights with figures and dismisses one", async ({ page }) => {
    await openDemo(page, "/review");
    const list = page.getByRole("region", { name: "Insights" });
    await expect(list.getByText("Idle cash")).toBeVisible();
    await expect(list.getByText("Idle", { exact: true })).toBeVisible();
    await list.getByRole("button", { name: "Dismiss Idle cash" }).click();
    await expect(list.getByText("Idle cash")).toHaveCount(0);
  });

  test("two quick dismissals share one Undo that restores both", async ({ page }) => {
    await openDemo(page, "/review");
    const list = page.getByRole("region", { name: "Insights" });
    await expect(list.getByText("Idle cash")).toBeVisible();
    await expect(list.getByText("Rent")).toBeVisible();
    await list.getByRole("button", { name: "Dismiss Rent" }).click();
    await list.getByRole("button", { name: "Dismiss Idle cash" }).click();
    await expect(list.getByText("Idle cash")).toHaveCount(0);
    await expect(list.getByText("Rent")).toHaveCount(0);
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(list.getByText("Idle cash")).toBeVisible();
    await expect(list.getByText("Rent")).toBeVisible();
  });
});

test.describe("review inbox on a phone", () => {
  test.use({ viewport: { width: 375, height: 800 } });
  test("has no horizontal overflow", async ({ page }) => {
    await openDemo(page, "/review");
    await expect(page.locator(".rv-card h2").first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

const clipped = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".rv, .rv *")]
      .filter((el) => getComputedStyle(el).textOverflow !== "ellipsis")
      .filter((el) => {
        const box = el.getBoundingClientRect();
        const parent = el.parentElement?.getBoundingClientRect();
        return (
          box.width > 0 &&
          parent !== undefined &&
          (box.right > parent.right + 1 || el.scrollWidth > el.clientWidth + 1)
        );
      })
      .map((el) => el.className || el.tagName),
  );

for (const width of [375, 1440]) {
  test(`review inbox shows every amount and chip whole at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page, "/review");
    await expect(merchant(page)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    expect(await clipped(page)).toEqual([]);
  });
}
