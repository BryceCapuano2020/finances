import { expect, type Locator, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const CELLS = 'button[aria-label^="Edit plan for "], button[aria-label^="Set plan for "]';
const bills = (page: Page) => page.locator('section.card[aria-label="Bills"]');
const billRow = (page: Page, name: string) =>
  bills(page).locator("tbody tr").filter({ hasText: name });
const nameOf = async (cell: Locator) =>
  ((await cell.getAttribute("aria-label")) ?? "").replace(/^(Edit|Set) plan for /, "");
const cellFor = (page: Page, name: string) =>
  page.locator(`[aria-label="Edit plan for ${name}"], [aria-label="Set plan for ${name}"]`);
const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name: `Plan for ${name}`, exact: true });

const type = async (page: Page, name: string, text: string) => {
  await cellFor(page, name).click();
  await field(page, name).fill(text);
  await field(page, name).press("Enter");
};

export const budgetEditing = () => {
  for (const width of [390, 1440])
    test.describe(`editing the Budget at ${width}px`, () => {
      test.use({ viewport: { width, height: 900 } });

      test.beforeEach(async ({ page }) => {
        await openDemo(page, "/budget");
        await expect(bills(page)).toBeVisible();
        await page.getByRole("button", { name: "Against plan", exact: true }).click();
        await expect(cellFor(page, "Groceries")).toBeVisible();
      });

      test("every editable amount opens with its row's number and then shows the one typed", async ({
        page,
      }) => {
        const names = await Promise.all((await page.locator(CELLS).all()).map(nameOf));
        expect(new Set(names).size).toBe(names.length);
        expect(names.length).toBeGreaterThan(3);
        for (const [i, name] of names.entries()) {
          const cell = cellFor(page, name);
          const shown = (await cell.innerText()).replace(/[$,]/g, "");
          await cell.click();
          await expect(field(page, name)).toHaveValue(/^0?$|^Set$/.test(shown) ? "" : shown);
          await field(page, name).fill(String(901 + i));
          await field(page, name).press("Enter");
          await expect(cell).toHaveText(`$${901 + i}`);
        }
      });

      test("an unpaid bill outside Fixed edits the bill", async ({ page }) => {
        await type(page, "Shield Insurance bill", "460");
        await expect(billRow(page, "Shield Insurance").locator('[data-label="Amount"]')).toHaveText(
          "$460",
        );
      });

      test("a paid bill's amount is text, and clearing the rest row leaves it alone", async ({
        page,
      }) => {
        const paid = bills(page)
          .locator("tbody tr")
          .filter({ has: page.locator(".bill-paid") });
        expect(await paid.count()).toBeGreaterThan(0);
        await expect(paid.locator(CELLS)).toHaveCount(0);
        const gas = billRow(page, "Gas & electric").filter({ hasText: "Dec 9" });
        await expect(gas.locator('[data-label="Amount"]')).toHaveText("$87");
        await type(page, "Gas & electric beyond bills", "0");
        await expect(billRow(page, "Gas & electric")).toHaveCount(1);
        await expect(gas.locator('[data-label="Amount"]')).toHaveText("$87");
      });

      test("an unpaid bill can't cost nothing", async ({ page }) => {
        const unpaid = bills(page)
          .locator("tbody tr")
          .filter({ hasNot: page.locator(".bill-paid") })
          .filter({ hasText: /Dec \d/ })
          .filter({ has: page.locator(CELLS) })
          .first();
        const name = await nameOf(unpaid.locator(CELLS));
        const before = await unpaid.locator(CELLS).innerText();
        for (const nothing of ["0", ""]) {
          await type(page, name, nothing);
          await expect(page.getByRole("alert").filter({ hasText: "Invalid" })).toBeVisible();
          await field(page, name).press("Escape");
          await expect(cellFor(page, name)).toHaveText(before);
        }
      });

      test("Tab and Enter move across the editable cells and skip the text", async ({ page }) => {
        const names = await Promise.all((await page.locator(CELLS).all()).map(nameOf));
        await cellFor(page, names[0] as string).click();
        for (const name of names.slice(1, 6)) {
          await page.keyboard.press("Tab");
          await expect(field(page, name)).toBeFocused();
        }
        await page.keyboard.press("Shift+Tab");
        await expect(field(page, names[4] as string)).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(cellFor(page, names[4] as string)).toBeFocused();
      });
    });
};
