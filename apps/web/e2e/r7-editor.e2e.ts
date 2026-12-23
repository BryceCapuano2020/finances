import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

const open = async (page: Page, id: string) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(`[data-tx-id="${id}"] .tx-main`).click();
  await expect(page.locator(".drawer")).toBeVisible();
};

const drawer = (page: Page) => page.locator(".drawer");

test.use({ viewport: { width: 1440, height: 900 } });

test.describe("editor saves as you go", () => {
  test("category applies at once, offers Undo, and has no Save button", async ({ page }) => {
    await open(page, "t-dinner");
    await expect(drawer(page).getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
    await pick(drawer(page), "Category", "Groceries");
    await expect(page.locator('[data-tx-id="t-dinner"]')).toContainText("Groceries");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator('[data-tx-id="t-dinner"]')).toContainText("Restaurants");
  });

  test("the Reviewed box follows changes made in the list", async ({ page }) => {
    await open(page, "t-dinner");
    const box = drawer(page).getByRole("button", { name: "Reviewed" });
    await expect(box).toHaveAttribute("aria-pressed", "false");
    await page.locator('[data-tx-id="t-dinner"] .check-btn').click();
    await expect(box).toHaveAttribute("aria-pressed", "true");
    await pick(drawer(page), "Category", "Groceries");
    await expect(page.locator('[data-tx-id="t-dinner"] .check-btn')).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("Escape in Notes keeps the note", async ({ page }) => {
    await open(page, "t-dinner");
    await drawer(page).getByLabel("Notes").fill("Split three ways");
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await page.locator('[data-tx-id="t-dinner"] .tx-main').click();
    await expect(drawer(page).getByLabel("Notes")).toHaveValue("Split three ways");
  });

  test("typing in the Category menu does not trigger list shortcuts", async ({ page }) => {
    await open(page, "t-dinner");
    await drawer(page)
      .getByRole("button", { name: /^Category/ })
      .click();
    await page.keyboard.type("rjkc");
    await expect(page.locator(".picker")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-tx-id="t-dinner"] .check-btn')).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(drawer(page)).toBeVisible();
  });

  test("a disabled category still shows in the editor", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await page
      .locator("tr", { has: page.getByRole("rowheader", { name: "Restaurants", exact: true }) })
      .getByRole("button", { name: "Restaurants", exact: true })
      .click();
    await page.getByText("Hide", { exact: true }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await page.evaluate(() => {
      window.location.hash = "/spending/transactions?tx=t-dinner";
    });
    await expect(drawer(page)).toBeVisible();
    await expect(drawer(page).getByRole("button", { name: /^Category/ })).toContainText(
      "Restaurants",
    );
  });
});

test.describe("editor and the list", () => {
  test("Escape returns focus to the row that opened the editor", async ({ page }) => {
    await open(page, "t-dinner");
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(page.locator('[data-tx-id="t-dinner"] .tx-main')).toBeFocused();
  });

  test("switching rows adds no history entries", async ({ page }) => {
    await open(page, "t-dinner");
    await page.locator('[data-tx-id="t-sam"] .tx-main').click();
    await page.locator('[data-tx-id="t-gear"] .tx-main').click();
    await page.goBack();
    await expect(page).not.toHaveURL(/tx=/);
  });

  test("j and k move the open editor with the highlight", async ({ page }) => {
    await open(page, "t-sam");
    const title = await drawer(page).locator("h2").innerText();
    await page.locator(".tx-main").first().focus();
    await page.keyboard.press("j");
    await expect(drawer(page).locator("h2")).not.toHaveText(title);
    const sel = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    await expect(page).toHaveURL(new RegExp(`tx=${sel}`));
  });

  test("a deep link scrolls to the row and highlights it", async ({ page }) => {
    await page.goto("/?demo#/spending/transactions?tx=t-venmo");
    await expect(drawer(page)).toBeVisible();
    const row = page.locator('[data-tx-id="t-venmo"]');
    await expect(row).toHaveClass(/sel/);
    await expect(row).toBeInViewport();
  });

  test("a link to a missing transaction says so and drops the id", async ({ page }) => {
    await page.goto("/?demo#/spending/transactions?tx=nope");
    await expect(page.getByText("Transaction not found")).toBeVisible();
    await expect(page).not.toHaveURL(/tx=/);
  });

  test("opening a row keeps the list wrapper's display, so no row is laid out again", async ({
    page,
  }) => {
    await page.goto("/?demo#/spending/transactions");
    await page.locator(".tx-block").first().waitFor();
    const wrapper = page.locator("main .card", { has: page.locator(".tx-block") }).locator("..");
    const display = () => wrapper.evaluate((el) => getComputedStyle(el).display);
    const closed = await display();
    await page.locator("[data-tx-open]").first().click();
    await expect(drawer(page)).toBeVisible();
    expect(await display()).toBe(closed);
  });

  test("placing the card restyles the card alone, not everything inside it", async ({ page }) => {
    await page.goto("/?demo#/spending/transactions");
    await page.locator("[data-tx-open]").first().click();
    await expect(drawer(page)).toBeVisible();
    const top = (el: Element) => getComputedStyle(el).getPropertyValue("--panel-top");
    expect(await drawer(page).evaluate(top)).toMatch(/px$/);
    expect(await drawer(page).locator(".panel-amount").evaluate(top)).toBe("");
  });

  test("below 1100 the editor floats over the list and Escape closes it", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/?demo#/spending/transactions");
    await page.locator(".tx-block").first().waitFor();
    const before = await page.locator(".with-panel, .card").first().boundingBox();
    await open(page, "t-dinner");
    const list = await page.locator(".with-panel .card").boundingBox();
    const box = await drawer(page).boundingBox();
    expect(Math.round(list?.width ?? 0)).toBe(Math.round(before?.width ?? 0));
    expect(box?.x ?? 0).toBeLessThan((list?.x ?? 0) + (list?.width ?? 0) - 100);
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
  });
});

test.describe("editor content", () => {
  test("a Venmo payment shows the person, no bank string, and a rule on the person", async ({
    page,
  }) => {
    await open(page, "t-venmo");
    await expect(drawer(page).locator("h2")).toHaveText("Riley Chen");
    await expect(drawer(page).locator("h2")).not.toContainText("VENMO PAYMENT");
    await expect(drawer(page).locator(".panel-source")).toContainText("VENMO PAYMENT RILEY CHEN");
    await pick(drawer(page), "Category", "Groceries");
    const offer = drawer(page).getByRole("button", { name: /^Always categorize/ });
    await expect(offer).toHaveText("Always categorize Riley Chen as Groceries");
    await offer.click();
    await expect(page.getByText(/^Rule saved/)).toBeVisible();
    await page.evaluate(() => {
      window.location.hash = "/settings/rules";
    });
    await expect(page.locator(".rule-when").first()).not.toContainText(/^Venmo/);
  });

  test("the offer needs a change, never repeats a rule that already covers it, and says Matches", async ({
    page,
  }) => {
    await open(page, "t-dinner");
    await expect(drawer(page).getByRole("button", { name: /^Always categorize/ })).toHaveCount(0);
    await pick(drawer(page), "Category", "Coffee shops");
    await expect(drawer(page).getByText(/^Matches \d+$/)).toBeVisible();
    await expect(drawer(page).getByText("A rule already does this.")).toHaveCount(0);
  });

  test("pending is a pill and money in shows a plus", async ({ page }) => {
    await open(page, "t-transit-refund");
    await expect(drawer(page).locator(".tag", { hasText: "Pending" })).toBeVisible();
    await page.locator('[data-tx-id="t-sam"] .tx-main').click();
    await expect(drawer(page).locator(".panel-amount")).toHaveText("+$30");
  });

  test("Payback is only offered for money in that is not pay or a transfer", async ({ page }) => {
    await open(page, "t-sam");
    await expect(drawer(page).getByRole("button", { name: /^Payback/ })).toBeVisible();
    await page.locator('.tx-block:has-text("Northwind Payroll") .tx-main').first().click();
    await expect(drawer(page).getByRole("button", { name: /^Payback/ })).toHaveCount(0);
  });

  test("Payback charges name the person and leave out transfers", async ({ page }) => {
    await open(page, "t-sam");
    await drawer(page)
      .getByRole("button", { name: /^Payback/ })
      .click();
    const options = page.locator(".menu-popover .menu-option");
    await expect(options.filter({ hasText: /^Venmo/ })).toHaveCount(0);
    await expect(options.filter({ hasText: "Transfer to" })).toHaveCount(0);
  });

  test("tags: icon remove, no leading hash, no gap when empty", async ({ page }) => {
    await open(page, "t-sam");
    await expect(drawer(page).locator(".tag-list")).toHaveCount(0);
    const input = drawer(page).getByLabel("Add tag");
    await input.fill("#trip");
    await expect(input).toHaveValue("trip");
    await input.press("Enter");
    const remove = drawer(page).getByRole("button", { name: "Remove tag trip" });
    await expect(remove.locator("svg")).toBeVisible();
    await expect(remove).not.toHaveText("x");
  });

  test("Close is an icon button", async ({ page }) => {
    await open(page, "t-sam");
    const close = drawer(page).getByRole("button", { name: "Close details" });
    await expect(close.locator("svg")).toBeVisible();
    await expect(close).toHaveText("");
  });
});
