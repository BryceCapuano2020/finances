import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

const row = (page: Page, name: string) =>
  page.locator("tr", { has: page.getByRole("rowheader", { name, exact: true }) });
const open = (page: Page, name: string) =>
  row(page, name).getByRole("button", { name, exact: true }).click();
const editor = (page: Page) => page.locator(".drawer");
const merge = async (page: Page, from: string, into: string) => {
  await open(page, from);
  await pick(editor(page), "Merge into", into);
  await editor(page).getByRole("button", { name: "Merge", exact: true }).click();
};

test.describe("categories follow-ups", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Merge into lists only the same type, sorted by group then name, without itself", async ({
    page,
  }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Pets");
    await editor(page)
      .getByRole("button", { name: /^Merge into/ })
      .click();
    const options = await page
      .locator(".menu-popover .menu-option")
      .evaluateAll((els) =>
        els.map((e) => [e.children[0]?.textContent ?? "", e.children[1]?.textContent ?? ""]),
      );
    const names = options.map(([name]) => name);
    expect(names).not.toContain("Pets");
    expect(names).not.toContain("Paychecks");
    expect(names).not.toContain("Transfer");
    expect(names).not.toContain("Security deposit");
    expect(names).toContain("Shopping");
    const keys = options.map(([name, group]) => `${group}|${name}`.toLowerCase());
    expect(keys).toEqual([...keys].sort());
  });

  test("Escape in the group suggestions closes only the suggestions", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Pets");
    await page.getByLabel("Group").click();
    await expect(page.getByRole("listbox", { name: "Suggested groups" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox", { name: "Suggested groups" })).toHaveCount(0);
    await expect(editor(page)).toBeVisible();
    await expect(page.locator(".toast")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(editor(page)).toHaveCount(0);
  });

  test("a suggestion fills the group", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Pets");
    await page.getByLabel("Group").fill("Hea");
    await page.getByRole("option", { name: "Health" }).click();
    await expect(page.getByLabel("Group")).toHaveValue("Health");
  });

  test("focus lands on the merged-into row after a merge", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await merge(page, "Pets", "Shopping");
    await expect(row(page, "Pets")).toHaveCount(0);
    await expect(
      row(page, "Shopping").getByRole("button", { name: "Shopping", exact: true }),
    ).toBeFocused();
  });

  test("a 40 character name keeps its icon size and truncates", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await page.getByRole("button", { name: "Add category" }).click();
    await page.getByLabel("Name").fill("W".repeat(40));
    await page.getByLabel("Group").fill("Lifestyle");
    await page.getByRole("button", { name: "Save" }).click();
    const long = row(page, "W".repeat(40));
    const icon = await long.locator(".cat-name svg").first().boundingBox();
    expect(icon?.width).toBe(16);
    const name = long.locator(".cat-open");
    expect(await name.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  });

  test("the discard toast shows the saved name", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await open(page, "Gym");
    await page.getByLabel("Name").fill("Gymnasium");
    await page.keyboard.press("Escape");
    await expect(page.locator(".toast")).toContainText("Discarded changes to Gym");
    await expect(page.locator(".toast")).not.toContainText("Gymnasium");
  });
});
