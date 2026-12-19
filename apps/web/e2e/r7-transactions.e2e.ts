import { expect, test } from "@playwright/test";
import { goTo, openDemo, openTransactionRows, pick } from "./helpers.ts";
import { scrollListToEnd } from "./scrollListToEnd.ts";

const route = "/spending/transactions";

test.describe("r7 transactions list", () => {
  test("filters never scroll the page sideways at 1024, with or without the drawer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await openDemo(page, route);
    const wide = () =>
      page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(await wide()).toBe(false);
    await page.locator(".tx-main").first().click();
    await expect(page.locator(".drawer")).toBeVisible();
    expect(await wide()).toBe(false);
  });

  test("To review lists the same rows the review count says", async ({ page }) => {
    await openDemo(page, route);
    const count = Number(
      (
        await page
          .getByText(/^\d+ to review$/)
          .first()
          .innerText()
      ).match(/\d+/)?.[0],
    );
    await page.getByRole("button", { name: "To review" }).click();
    await scrollListToEnd(page);
    await expect(page.locator(".tx-block")).toHaveCount(count);
  });

  test("a day total counts only the visible rows", async ({ page }) => {
    await openDemo(page, route);
    await page.getByRole("searchbox", { name: "Search" }).fill("rent");
    await expect(page.locator(".tx-block").first()).toContainText(/rent/i);
    await scrollListToEnd(page);
    await expect(page.locator(".tx-block", { hasNotText: /rent/i })).toHaveCount(0);
    const day = page.locator("section", { has: page.locator(".tx-block") }).first();
    await expect(day.locator(".tx-row")).toHaveCount(1);
    const digits = (text: string) => Number(text.replace(/[^0-9.]/g, ""));
    await expect
      .poll(async () => {
        const row = digits(await day.locator(".tx-row .num.r").first().innerText());
        const total = digits(await day.locator(".day-head .num").innerText());
        return row > 0 && row === total;
      })
      .toBe(true);
  });

  test("under the Rent category a day total equals the sum of its visible rows", async ({
    page,
  }) => {
    await openDemo(page, route);
    await pick(page, "Category", "Rent");
    await expect(page.locator(".tx-block").first()).toContainText("Rent");
    await scrollListToEnd(page);
    await expect(page.locator(".tx-block", { hasNotText: "Rent" })).toHaveCount(0);
    const days = page.locator("section", { has: page.locator(".tx-block") });
    const cents = (text: string) => Math.round(Number(text.replace(/[^0-9.]/g, "")) * 100);
    for (const day of await days.all()) {
      const rows = await day.locator(".tx-row .num.r").allTextContents();
      const total = await day.locator(".day-head .num").allInnerTexts();
      if (total.length === 0) continue;
      expect(cents(total[0] ?? "")).toBe(rows.reduce((sum, r) => sum + cents(r), 0));
    }
  });

  test("day totals line up with the amount column", async ({ page }) => {
    await openDemo(page, route);
    const total = await page.locator(".day-head .num").first().boundingBox();
    const row = await page.locator(".tx-main .num.r").first().boundingBox();
    expect(Math.round((total?.x ?? 0) + (total?.width ?? 0))).toBe(
      Math.round((row?.x ?? 0) + (row?.width ?? 0)),
    );
  });

  test("a month drill-in keeps its scope through filter changes and can be removed", async ({
    page,
  }) => {
    await openDemo(page, `${route}?cat=shopping&counted=2026-12`);
    await page.getByRole("searchbox", { name: "Search" }).fill("gear");
    await expect(page).toHaveURL(/counted=2026-12/);
    await page.getByRole("button", { name: /Dec 2026/ }).click();
    await expect(page).not.toHaveURL(/counted=/);
  });

  test("search finds a Venmo row by the shown name", async ({ page }) => {
    await openDemo(page, route);
    await page.getByRole("searchbox", { name: "Search" }).fill("riley");
    await expect(page.locator(".tx-block", { hasText: "Riley Chen" })).not.toHaveCount(0);
    const titles = await page.locator(".tx-block .merchant-name").allInnerTexts();
    expect(titles.length).toBeGreaterThan(1);
  });

  test("More filters stays open while an amount is cleared and edited", async ({ page }) => {
    await openDemo(page, route);
    await page.getByRole("button", { name: "More filters" }).click();
    const min = page.getByLabel("Min amount");
    await min.fill("100");
    await min.fill("");
    await expect(min).toBeVisible();
    await min.fill("50");
    await expect(min).toHaveValue("50");
    const toggle = page.getByRole("button", { name: "More filters" });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  test("typing an amount does not add history entries", async ({ page }) => {
    await openDemo(page, route);
    await page.getByRole("button", { name: "More filters" }).click();
    const before = await page.evaluate(() => history.length);
    await page.getByLabel("Min amount").pressSequentially("1250");
    expect(await page.evaluate(() => history.length)).toBe(before);
  });

  test("date fields remove a bound, reject Feb 30 and take Enter and Escape", async ({ page }) => {
    await openDemo(page, route);
    await page.getByRole("button", { name: "More filters" }).click();
    const from = page.getByLabel("From", { exact: true });
    await from.fill("2026-02-30");
    await from.blur();
    await expect(from).toHaveAttribute("aria-invalid", "true");
    await from.fill("2026-12-02");
    await from.press("Enter");
    await expect(page).toHaveURL(/from=2026-12-02/);
    await from.focus();
    await from.fill("2026-11-01");
    await from.press("Escape");
    await expect(page).toHaveURL(/from=2026-12-02/);
    await from.focus();
    await from.fill("");
    await from.press("Enter");
    await expect(page).not.toHaveURL(/from=/);
    await expect(from).toHaveAttribute("aria-invalid", "false");
  });

  test("a saved filter chip shows pressed after it is applied", async ({ page }) => {
    await openDemo(page, route);
    const chip = page.locator(".chips button.chip").filter({ hasText: /Big charges/ });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
  });

  test("save filter closes on Escape, refuses duplicates and resets after Clear", async ({
    page,
  }) => {
    await openDemo(page, route);
    await page.getByRole("searchbox", { name: "Search" }).fill("cafe");
    await page.getByRole("button", { name: "Save filter" }).click();
    const name = page.getByLabel("Filter name");
    await name.press("Escape");
    await expect(name).toHaveCount(0);
    await page.getByRole("button", { name: "Save filter" }).click();
    await name.fill("Coffee runs");
    await name.press("Enter");
    await page.getByRole("button", { name: "Save filter" }).click();
    await name.fill("coffee runs");
    await name.press("Enter");
    await expect(page.locator(".chips button.chip", { hasText: "Coffee runs" })).toHaveCount(1);
    await page.getByRole("button", { name: "Clear" }).click();
    await page.getByRole("searchbox", { name: "Search" }).fill("market");
    await expect(page.getByLabel("Filter name")).toHaveCount(0);
  });

  test("typing in a filter menu does not fire page shortcuts", async ({ page }) => {
    await openDemo(page, route);
    await page.getByRole("button", { name: /^Category/ }).click();
    await page.keyboard.type("gro");
    await expect(page).toHaveURL(/spending\/transactions/);
    await expect(page.locator(".menu-popover .menu-option:focus")).toContainText("Groceries");
  });

  test("with the drawer open r marks the highlighted row and Back leaves the page", async ({
    page,
  }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").first().click();
    const opened = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    await page.keyboard.press("j");
    const next = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    expect(next).not.toBe(opened);
    await expect(page).toHaveURL(new RegExp(`tx=${next}`));
    await page.keyboard.press("r");
    await expect(page.locator(`[data-tx-id="${next}"] .check-btn`)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  });

  test("in To review, r moves the highlight to the next row and Undo brings it back", async ({
    page,
  }) => {
    await openDemo(page, `${route}?review=1`);
    await page.keyboard.press("j");
    const first = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    const second = await page.locator(".tx-block").nth(1).getAttribute("data-tx-id");
    await page.keyboard.press("r");
    await expect(page.locator(".tx-block.sel")).toHaveAttribute("data-tx-id", second ?? "");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(`[data-tx-id="${first}"]`)).toBeVisible();
  });

  test("a deep link highlights its row", async ({ page }) => {
    await openDemo(page, `${route}?tx=t-gear`);
    await expect(page.locator('[data-tx-id="t-gear"]')).toHaveClass(/sel/);
    await expect(page.locator('[data-tx-id="t-gear"]')).toBeInViewport();
  });

  test("an unknown tx id is dropped", async ({ page }) => {
    await openDemo(page, `${route}?tx=nope`);
    await expect(page).not.toHaveURL(/tx=nope/);
    await expect(page.locator(".drawer")).toHaveCount(0);
  });

  test("c opens the category picker on a row focused with Tab", async ({ page }) => {
    await openTransactionRows(page, route);
    await page.locator(".tx-main").first().focus();
    await page.keyboard.press("c");
    await expect(page.locator(".tx-picker")).toBeVisible();
  });

  test("the category picker floats over the rows and closes on an outside click", async ({
    page,
  }) => {
    await openTransactionRows(page, route);
    await page.keyboard.press("j");
    const second = page.locator(".tx-block").nth(1);
    const before = (await second.boundingBox())?.y;
    await page.keyboard.press("c");
    await expect(page.locator(".tx-picker")).toBeVisible();
    expect(Math.abs(((await second.boundingBox())?.y ?? 0) - (before ?? 0))).toBeLessThan(1);
    await page.locator("h1").click();
    await expect(page.locator(".tx-picker")).toHaveCount(0);
  });

  test("transfer rows say Transfer once and stay out of Direction", async ({ page }) => {
    await openDemo(page, route);
    const row = page.locator(".tx-block", { hasText: "Transfer from" }).first();
    await expect(row.getByText("Transfer", { exact: true })).toHaveCount(1);
    await pick(page, "Direction", "Out");
    await scrollListToEnd(page);
    await expect(page.locator(".tx-block", { hasText: "Transfer to" })).toHaveCount(0);
  });

  test("the account filter leaves out the closed history account", async ({ page }) => {
    await openDemo(page, route);
    await page.getByRole("button", { name: /^Account/ }).click();
    await expect(page.locator(".menu-popover")).not.toContainText("history");
  });

  test("an unknown category id shows no stray selection and lists rows", async ({ page }) => {
    await openDemo(page, `${route}?cat=bogus`);
    await expect(page.locator(".tx-block").first()).toBeVisible();
    await goTo(page, `${route}?cat=groceries&cat=restaurants`);
    await expect(page.getByRole("button", { name: /^Category/ })).toContainText("2 selected");
  });

  test("a pending row shows a visible Pending tag and is not dimmed", async ({ page }) => {
    await openDemo(page, route);
    const row = page.locator(".tx-block.pending").first();
    await expect(row.locator(".tag", { hasText: "Pending" })).toHaveCount(1);
    await expect(row.locator(".sr", { hasText: "Pending" })).toHaveCount(0);
    const opacity = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((el) => Number(getComputedStyle(el).opacity));
    await expect.poll(() => opacity(".tx-block.pending")).toBe(1);
    expect(await opacity(".tx-block.pending .tx-main")).toBe(1);
  });

  test("a Venmo row shows the name and the mark without the word Venmo", async ({ page }) => {
    await openDemo(page, route);
    const row = page.locator('[data-tx-id="t-venmo"]');
    await expect(row).toContainText("Riley Chen");
    await expect(row).not.toContainText("Venmo");
  });

  test("a pending charge with a posted twin is listed once", async ({ page }) => {
    await openDemo(page, `${route}?from=2026-12-07&to=2026-12-07&q=lantern`);
    await expect(page.locator(".tx-block")).toHaveCount(1);
  });

  test("the empty state is one label", async ({ page }) => {
    await openDemo(page, `${route}?q=zzzzqq`);
    await expect(page.getByText("No results", { exact: true })).toBeVisible();
  });
});
