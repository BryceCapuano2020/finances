import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo, pick } from "./helpers.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const card = (page: Page) => page.locator(".rv-card").first();
const title = (page: Page) => card(page).locator("h2");
const done = (page: Page) => page.locator(".rv-progress .done");
const drawer = (page: Page) => page.locator(".drawer");
const choice = (page: Page) => card(page).locator(".rv-pick:not([data-other])");
const reachPickable = async (page: Page) => {
  for (let i = 0; i < 40 && (await choice(page).count()) === 0; i++)
    await page.getByRole("button", { name: "Next" }).click();
  await expect(choice(page).first()).toBeVisible();
};
const undo = (page: Page) => page.locator(".rv-undo");

for (const size of SIZES) {
  test.describe(`safety 6 to 22 at ${size.width}`, () => {
    test.use({ viewport: size });

    test("Review returns to the same card after leaving", async ({ page }) => {
      await openDemo(page, "/review");
      await page.getByRole("button", { name: "Next" }).click();
      await page.getByRole("button", { name: "Next" }).click();
      const third = await title(page).innerText();
      const before = await done(page).count();
      await goTo(page, "/spending");
      await expect(page.locator("main h1")).not.toHaveText("Review");
      await goTo(page, "/review");
      await expect(title(page)).toHaveText(third);
      expect(await done(page).count()).toBe(before);
    });

    test("a done card shows Reviewed, and Confirm on it changes nothing", async ({ page }) => {
      await openDemo(page, "/review");
      await reachPickable(page);
      const first = await title(page).innerText();
      await choice(page).first().click();
      await expect(done(page)).toHaveCount(1);
      await expect(page.locator(".toast")).toHaveCount(1);
      await page.getByRole("button", { name: "Previous" }).click();
      await expect(title(page)).toHaveText(first);
      await expect(card(page).locator(".rv-chips")).toContainText("Reviewed");
      await card(page)
        .getByRole("button", { name: /Confirm/ })
        .click();
      await expect(title(page)).not.toHaveText(first);
      await expect(page.locator(".toast")).toHaveCount(1);
      await expect(page.locator(".toast")).not.toContainText("Confirmed");
      await undo(page).click();
      await expect(done(page)).toHaveCount(0);
      await expect(title(page)).toHaveText(first);
    });

    test("a different category on a done card saves with a toast", async ({ page }) => {
      await openDemo(page, "/review");
      await reachPickable(page);
      await choice(page).first().click();
      await page.getByRole("button", { name: "Previous" }).click();
      const other = choice(page).nth(1);
      const name = (await other.innerText()).replace(/^\d\s*/, "").trim();
      await other.click();
      await expect(page.locator(".toast").last()).toContainText(`set to ${name}`);
    });

    test("the shortcut sheet lists O for Category and no slash", async ({ page }) => {
      await openDemo(page, "/review");
      await page.keyboard.press("?");
      const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
      const row = sheet.locator(".line", { hasText: "Category" });
      await expect(row.locator("kbd")).toHaveText(["O"]);
      await expect(sheet.locator("kbd", { hasText: "/" })).toHaveCount(0);
    });

    test("hide rest opens Categories and changes nothing", async ({ page }) => {
      await openDemo(page, "/spending");
      await page.keyboard.press("Control+k");
      const input = page.getByLabel("Search pages, merchants and actions");
      await input.fill("hide rest");
      await input.press("Enter");
      await expect(page).toHaveURL(/settings\/categories\?category=restaurants/);
      await expect(page.locator(".drawer")).toBeVisible();
      // One read, no retry: focus must already be on the hide control when the panel shows.
      const focus = await page.evaluate(() => ({
        role: document.activeElement?.getAttribute("role"),
        checked: document.activeElement?.getAttribute("aria-checked"),
      }));
      expect(focus).toEqual({ role: "switch", checked: "false" });
      await expect(page.locator(".toast")).toHaveCount(0);
    });

    test("hide restaurants hides with Undo", async ({ page }) => {
      await openDemo(page, "/spending");
      await page.keyboard.press("Control+k");
      const input = page.getByLabel("Search pages, merchants and actions");
      await input.fill("hide restaurants");
      await input.press("Enter");
      await expect(page.locator(".toast")).toContainText("Restaurants hidden");
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(page.getByText("Restaurants hidden")).toHaveCount(0);
    });

    test("partial recategorize and account names offer no command", async ({ page }) => {
      await openDemo(page, "/spending/transactions");
      await page.keyboard.press("Control+k");
      const input = page.getByLabel("Search pages, merchants and actions");
      await input.fill("move corner to rest");
      await expect(page.locator(".palette-list")).not.toContainText("Recategorize");
      await input.fill("recategorize corner market to restaurants");
      await expect(page.locator(".palette-list")).toContainText("Recategorize Corner Market");
      await input.fill("hide account sav");
      await expect(page.locator(".palette-list")).not.toContainText("Hide account");
      await input.fill("hide account example bank 1001");
      await expect(page.locator(".palette-list")).toContainText("Hide account Example Bank 1001");
    });

    test("the rule editor shows, edits and removes a statement condition", async ({ page }) => {
      await openDemo(page, "/settings/rules");
      await page.getByRole("button", { name: "New rule" }).click();
      const editor = page.getByRole("complementary", { name: "New rule" });
      await pick(editor, "Add condition", "Statement");
      const line = editor.locator('[data-field="statement"]');
      await expect(line).toContainText("contains");
      const text = line.getByRole("textbox");
      await text.fill("Riley Chen");
      await expect(editor.locator(".rule-preview-count")).not.toHaveText(/^0 /);
      const count = await editor.locator(".rule-preview-count").innerText();
      await text.fill("zzzz nothing");
      await expect(editor.locator(".rule-preview-count")).toHaveText("0 transactions");
      await text.fill("Riley Chen");
      await expect(editor.locator(".rule-preview-count")).toHaveText(count);
      await pick(editor, "Add action", "Category");
      await pick(editor, "Category", "Groceries");
      await editor.getByRole("button", { name: "Save" }).click();
      // The row appears before the save settles, and the editor closes after it. A click in
      // between would be undone by that close, so wait for the editor to be gone first.
      await expect(editor).toHaveCount(0);
      await expect(page.locator("[data-rule]").first()).toContainText("statement Riley Chen");
      await page.locator("[data-rule]").first().locator(".rule-when").click();
      const reopened = page.getByRole("complementary", { name: "Edit rule" });
      await expect(reopened.locator('[data-field="statement"]').getByRole("textbox")).toHaveValue(
        "Riley Chen",
      );
      await expect(reopened.locator('[data-field="amount"]')).toHaveCount(0);
      await reopened.getByRole("button", { name: "Remove statement" }).click();
      await expect(reopened.getByText("Add a condition")).toBeVisible();
      await expect(reopened.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    test("a manual statement rule adds no Amount line", async ({ page }) => {
      await openDemo(page, "/settings/rules");
      await page.getByRole("button", { name: "New rule" }).click();
      const editor = page.getByRole("complementary", { name: "New rule" });
      await pick(editor, "Add condition", "Statement");
      await editor.getByRole("textbox", { name: "Statement text" }).fill("Riley Chen");
      await expect(editor.locator('[data-field="amount"]')).toHaveCount(0);
      await expect(editor.locator(".rule-preview")).toContainText("+$");
    });

    test("j and k move rows after clicking Reviewed in the drawer", async ({ page }) => {
      await openDemo(page, "/spending/transactions");
      const rows = page.locator(".tx-block");
      const second = (await rows.nth(1).getAttribute("data-tx-id")) ?? "";
      await rows.nth(0).locator(".tx-main").click();
      await drawer(page).getByRole("button", { name: "Reviewed" }).click();
      await page.keyboard.press("j");
      await expect(page).toHaveURL(new RegExp(`tx=${second}`));
      await page.keyboard.press("k");
      await expect(page).not.toHaveURL(new RegExp(`tx=${second}`));
      await drawer(page).getByLabel("Add tag").fill("jk");
      await expect(drawer(page).getByLabel("Add tag")).toHaveValue("jk");
      await page.keyboard.press("Escape");
    });

    test("the drawer stays on the row after Reviewed, and Undo keeps it", async ({ page }) => {
      await openDemo(page, "/spending/transactions?review=1");
      const first = page.locator(".tx-block").nth(0);
      const id = (await first.getAttribute("data-tx-id")) ?? "";
      await first.locator(".tx-main").click();
      const url = page.url();
      const button = drawer(page).getByRole("button", { name: "Reviewed" });
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      expect(page.url()).toBe(url);
      await expect(page.locator(`.tx-block[data-tx-id="${id}"]`)).toHaveCount(1);
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(button).toHaveAttribute("aria-pressed", "false");
      expect(page.url()).toBe(url);
    });

    test("closing the drawer after Reviewed removes the row", async ({ page }) => {
      await openDemo(page, "/spending/transactions?review=1");
      const first = page.locator(".tx-block").nth(0);
      const id = (await first.getAttribute("data-tx-id")) ?? "";
      await first.locator(".tx-main").click();
      await drawer(page).getByRole("button", { name: "Reviewed" }).click();
      await expect(page.locator(`.tx-block[data-tx-id="${id}"]`)).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(page.locator(`.tx-block[data-tx-id="${id}"]`)).toHaveCount(0);
    });

    test("r with the drawer open keeps the drawer on the row", async ({ page }) => {
      await openDemo(page, "/spending/transactions?review=1");
      const first = page.locator(".tx-block").nth(0);
      const id = (await first.getAttribute("data-tx-id")) ?? "";
      await first.locator(".tx-main").click();
      await page.keyboard.press("r");
      await expect(page).toHaveURL(new RegExp(`tx=${id}`));
      await expect(page.locator(`.tx-block[data-tx-id="${id}"]`)).toHaveCount(1);
    });
  });
}
