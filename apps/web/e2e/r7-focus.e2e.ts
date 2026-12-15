import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo, pick } from "./helpers.ts";

const activeIn = (page: Page, selector: string) =>
  page.evaluate((s) => !!document.activeElement?.closest(s), selector);

const undo = (page: Page) => page.locator(".toast").getByRole("button", { name: "Undo" }).click();

const editorOf = (page: Page, name = "Edit rule") => page.getByRole("complementary", { name });

const crashShell = (page: Page) =>
  page.addInitScript(() => {
    const original = Date.prototype.toLocaleString;
    Date.prototype.toLocaleString = function (...args) {
      if ((window as unknown as { crashNow?: boolean }).crashNow) throw new Error("boom");
      return original.apply(this, args);
    };
  });

test.describe("a shell crash", () => {
  test("keeps demo edits, sets the tab title and recovers with Retry", async ({ page }) => {
    await crashShell(page);
    await openDemo(page, "/spending/transactions");
    const row = page.locator("[data-tx-id]").first();
    const id = await row.getAttribute("data-tx-id");
    const check = page.locator(`[data-tx-id="${id}"] .check-btn`);
    const before = await check.getAttribute("aria-pressed");
    await check.click();
    await expect(check).not.toHaveAttribute("aria-pressed", before ?? "");
    const after = await check.getAttribute("aria-pressed");
    await page.evaluate(() => {
      (window as unknown as { crashNow: boolean }).crashNow = true;
    });
    await goTo(page, "/spending");
    await expect(page.locator(".error-frame")).toBeVisible();
    await expect(page).toHaveTitle("Can't load | Ingot");
    await page.evaluate(() => {
      (window as unknown as { crashNow: boolean }).crashNow = false;
    });
    await page.locator(".error-frame").getByRole("button", { name: "Retry" }).click();
    await goTo(page, "/spending/transactions");
    await expect(page.locator(`[data-tx-id="${id}"] .check-btn`)).toHaveAttribute(
      "aria-pressed",
      after ?? "",
    );
  });

  test("demo edits survive a page reload", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const id = await page.locator("[data-tx-id]").first().getAttribute("data-tx-id");
    const check = page.locator(`[data-tx-id="${id}"] .check-btn`);
    await check.click();
    const after = await check.getAttribute("aria-pressed");
    await page.reload();
    await page.locator("main h1").waitFor();
    await expect(page.locator(`[data-tx-id="${id}"] .check-btn`)).toHaveAttribute(
      "aria-pressed",
      after ?? "",
    );
  });
});

test.describe("focus after Undo", () => {
  test("Transactions: a reviewed row gets focus back", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.keyboard.press("j");
    const id = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    await page.keyboard.press("r");
    await undo(page);
    await expect.poll(() => activeIn(page, `[data-tx-id="${id}"]`)).toBe(true);
  });

  test("Transactions: a category change gets focus back on its row", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.getByRole("searchbox", { name: "Search" }).fill("Metro");
    await page.locator(".tx-main").first().click();
    const id = await page
      .locator(".drawer")
      .evaluate(() => document.querySelector<HTMLElement>(".tx-block.sel")?.dataset.txId ?? "");
    await pick(page.locator(".drawer"), "Category", "Public transit");
    await undo(page);
    await expect.poll(() => activeIn(page, `[data-tx-id="${id}"]`)).toBe(true);
  });

  test("Transactions: a row that is gone sends focus to the heading", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.keyboard.press("j");
    await page.keyboard.press("r");
    await page.getByRole("searchbox", { name: "Search" }).fill("zzzz-no-match");
    await undo(page);
    await expect(page.locator("main h1")).toBeFocused();
  });

  test("Rules: a deleted rule gets focus back on its row", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    await page.locator("[data-rule='rule3'] .rule-when").click();
    await editorOf(page).getByRole("button", { name: "Delete rule" }).click();
    await undo(page);
    await expect.poll(() => activeIn(page, "[data-rule='rule3']")).toBe(true);
  });

  test("Rules: a created rule that Undo removes sends focus to the heading", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    await page.getByRole("button", { name: "New rule" }).click();
    const editor = editorOf(page, "New rule");
    await editor.getByLabel("Merchant", { exact: true }).fill("Corner Cafe");
    await pick(editor, "Add action", "Hide from spending");
    await editor.getByRole("button", { name: "Save" }).click();
    await undo(page);
    await expect(page.locator("main h1")).toBeFocused();
  });
});

test.describe("rule editor focus", () => {
  test("removing Amount out moves focus to the next control", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    await page.locator("[data-rule='rule3'] .rule-when").click();
    const editor = editorOf(page);
    await pick(editor, "Add condition", "Amount out");
    await editor.getByRole("button", { name: "Remove amount out" }).click();
    await expect(editor.getByRole("button", { name: /^Add condition/ })).toBeFocused();
  });

  test("removing a field with a following field focuses that field", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    await page.locator("[data-rule='rule3'] .rule-when").click();
    const editor = editorOf(page);
    await pick(editor, "Add action", "Hide from spending");
    await pick(editor, "Add action", "Rename merchant");
    await editor.getByRole("button", { name: "Remove category" }).click();
    await expect(editor.getByLabel("Rename merchant")).toBeFocused();
  });

  test("Add condition and Add action focus the new field", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    await page.getByRole("button", { name: "New rule" }).click();
    const editor = editorOf(page, "New rule");
    await pick(editor, "Add action", "Rename merchant");
    await expect(editor.getByLabel("Rename merchant")).toBeFocused();
    await pick(editor, "Add condition", "Account");
    await expect.poll(() => activeIn(page, "[data-field='account']")).toBe(true);
  });
});

const ACTION_ROW = /^(←\s*Previous|→\s*Next|.*Undo|New rule|Save|Cancel|Delete rule)$/;

const coveredControls = (page: Page) =>
  page.evaluate((source) => {
    const actionRow = new RegExp(source);
    const toast = document.querySelector(".toast")?.getBoundingClientRect();
    if (!toast) return ["no toast"];
    return [...document.querySelectorAll("a[href], button")]
      .filter((el) => !el.closest(".toast"))
      .filter((el) => actionRow.test(el.textContent?.trim() ?? ""))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width > 0 &&
          r.left < toast.right &&
          r.right > toast.left &&
          r.top < toast.bottom &&
          r.bottom > toast.top
        );
      })
      .map((el) => el.textContent?.trim() ?? "");
  }, ACTION_ROW.source);

for (const size of [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]) {
  test.describe(`toast placement at ${size.width}`, () => {
    test.use({ viewport: size });

    test("Review: the toast covers no controls", async ({ page }) => {
      await openDemo(page, "/review");
      await page.keyboard.press("e");
      await expect(page.locator(".toast")).toBeVisible();
      await page.waitForTimeout(400);
      expect(await coveredControls(page)).toEqual([]);
    });

    test("Transactions: the toast covers no controls", async ({ page }) => {
      await openDemo(page, "/spending/transactions");
      await page.keyboard.press("j");
      await page.keyboard.press("r");
      await expect(page.locator(".toast")).toBeVisible();
      await page.waitForTimeout(400);
      expect(await coveredControls(page)).toEqual([]);
    });

    test("Rules: the toast covers no controls", async ({ page }) => {
      await openDemo(page, "/settings/rules");
      await page.locator("[data-rule='rule3'] .rule-when").click();
      await editorOf(page).getByRole("button", { name: "Delete rule" }).click();
      await expect(page.locator(".toast")).toBeVisible();
      await page.waitForTimeout(400);
      expect(await coveredControls(page)).toEqual([]);
    });
  });
}

test("Cmd+Z in Review dismisses the toast it undid", async ({ page }) => {
  await openDemo(page, "/review");
  await page.keyboard.press("e");
  await expect(page.locator(".toast")).toBeVisible();
  await page.keyboard.press("Meta+z");
  await expect(page.locator(".toast")).toHaveCount(0);
});

test("the Undo button in Review dismisses its toast", async ({ page }) => {
  await openDemo(page, "/review");
  await page.keyboard.press("e");
  await undo(page);
  await expect(page.locator(".toast")).toHaveCount(0);
});
