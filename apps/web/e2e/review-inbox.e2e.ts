import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const count = (page: Page) => page.locator(".rv-count");
const card = (page: Page) => page.locator(".rv-card").first();
const merchant = (page: Page) => card(page).locator("h2");
const done = (page: Page) => page.locator(".rv-progress .done");

const gotoPayback = async (page: Page) => {
  while (
    !(await card(page)
      .getByRole("button", { name: /Payback/ })
      .count())
  ) {
    await page.keyboard.press("j");
  }
};

const gotoReview = async (page: Page) => {
  while (!(await card(page).getByRole("group", { name: "Category" }).count())) {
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
    await expect(count(page)).toHaveText(/1 of \d+/);
    await expect(page.locator(".rv-progress span").first()).toBeVisible();
    await expect(page.locator(".rv-next .rv-queue-row").first()).toBeVisible();
    await expect(page.locator("main").getByText("⌘K")).toBeVisible();
  });

  test("e confirms and advances", async ({ page }) => {
    const first = await merchant(page).innerText();
    await page.keyboard.press("e");
    await expect(done(page)).toHaveCount(1);
    await expect(count(page)).toHaveText(/2 of/);
    await expect(merchant(page)).not.toHaveText(first);
  });

  test("a number key picks that category", async ({ page }) => {
    await gotoReview(page);
    await page.keyboard.press("2");
    await expect(done(page)).toHaveCount(1);
    await page.keyboard.press("k");
    await expect(card(page).locator(".rv-pick.on")).toContainText(/\w/);
  });

  test("slash opens the full picker and enter applies", async ({ page }) => {
    await gotoReview(page);
    await page.keyboard.press("/");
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
    await expect(done(page)).toHaveCount(1);
  });

  test("j and k move without acting", async ({ page }) => {
    const first = await merchant(page).innerText();
    await page.keyboard.press("j");
    await expect(count(page)).toHaveText(/2 of/);
    await expect(merchant(page)).not.toHaveText(first);
    await page.keyboard.press("k");
    await expect(merchant(page)).toHaveText(first);
    await expect(done(page)).toHaveCount(0);
  });

  test("command z undoes the last action", async ({ page }) => {
    const first = await merchant(page).innerText();
    await page.keyboard.press("e");
    await expect(done(page)).toHaveCount(1);
    await page.keyboard.press("Meta+z");
    await expect(done(page)).toHaveCount(0);
    await expect(merchant(page)).toHaveText(first);
  });

  test("p lists the suggested charge first and a pick links the payback", async ({ page }) => {
    await gotoPayback(page);
    await page.keyboard.press("p");
    const list = page.getByRole("dialog", { name: "Link payback" });
    await expect(list).toBeVisible();
    await expect(list.getByRole("button", { name: /No match/ })).toBeVisible();
    await page.keyboard.press("1");
    await expect(list).toHaveCount(0);
    await expect(done(page)).toHaveCount(1);
  });

  test("e on a payback card links the suggested charge", async ({ page }) => {
    while ((await merchant(page).innerText()) !== "Sam Rivera") await page.keyboard.press("j");
    await page.keyboard.press("e");
    await expect(done(page)).toHaveCount(1);
    await goTo(page, "/spending/transactions");
    await expect(page.locator('[data-tx-id="t-dinner"]')).toContainText("Paid back $30");
  });

  test("p then n keeps the payback unlinked", async ({ page }) => {
    await gotoPayback(page);
    await page.keyboard.press("p");
    await page.keyboard.press("n");
    await expect(done(page)).toHaveCount(1);
  });

  test("paybacks show a chip and a green amount in the queue", async ({ page }) => {
    const row = page.locator(".rv-next .rv-queue-row", { hasText: "Payback" }).first();
    for (let i = 0; i < 10 && !(await row.count()); i++) await page.keyboard.press("j");
    await expect(row).toBeVisible();
    await expect(row.locator(".rv-amount.pos")).toBeVisible();
  });

  test("keys are ignored while the search input has focus", async ({ page }) => {
    await page.getByRole("button", { name: /Search or jump/ }).click();
    await page.getByRole("dialog", { name: "Search" }).getByRole("textbox").fill("e");
    await page.keyboard.press("e");
    await expect(done(page)).toHaveCount(0);
  });
});

test.describe("review inbox mouse", () => {
  test.beforeEach(async ({ page }) => openDemo(page, "/review"));

  test("buttons act and every target is at least 44px", async ({ page }) => {
    const buttons = page.locator(".rv button");
    const n = await buttons.count();
    for (let i = 0; i < n; i++) {
      const box = await buttons.nth(i).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    }
    await card(page)
      .getByRole("button", { name: /Confirm/ })
      .click();
    await expect(done(page)).toHaveCount(1);
    await card(page)
      .getByRole("button", { name: /Exclude/ })
      .click();
    await expect(done(page)).toHaveCount(2);
    await page.getByRole("button", { name: /Undo/ }).click();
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
    await gotoPayback(page);
    await page.keyboard.press("p");
    await expect(page.getByRole("dialog", { name: "Link payback" })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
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
    await gotoPayback(page);
    expect(await clipped(page)).toEqual([]);
  });
}

test("arrow keys move through the inbox and the legend shows them", async ({ page }) => {
  await openDemo(page, "/review");
  const first = await merchant(page).innerText();
  await page.keyboard.press("ArrowDown");
  await expect(merchant(page)).not.toHaveText(first);
  await page.keyboard.press("ArrowUp");
  await expect(merchant(page)).toHaveText(first);
  await expect(page.locator(".rv-foot")).toContainText("↓");
  await expect(page.locator(".rv-foot")).toContainText("↑");
  await expect(page.locator(".rv-foot")).not.toContainText("J");
});
