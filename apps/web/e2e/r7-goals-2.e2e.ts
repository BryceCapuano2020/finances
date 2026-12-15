import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: Page, name: string) => page.getByRole("region", { name });
const editor = (page: Page) => page.locator(".drawer");
const boxes = (page: Page) =>
  page
    .locator(".cards > *")
    .evaluateAll((els) => els.map((e) => JSON.stringify(e.getBoundingClientRect().toJSON())));

for (const size of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
]) {
  test.describe(`r7 goals follow-ups at ${size.width}`, () => {
    test.use({ viewport: size });

    test.beforeEach(async ({ page }) => {
      await openDemo(page, "/plan/goals");
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    });

    test("opening a goal panel moves no card", async ({ page }) => {
      const before = await boxes(page);
      await card(page, "Trip fund").getByRole("button", { name: "Trip fund" }).click();
      await expect(page.getByRole("complementary", { name: "Trip fund details" })).toBeVisible();
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
      expect(await boxes(page)).toEqual(before);
    });

    test("Add goal moves no card either", async ({ page }) => {
      const before = await boxes(page);
      await page.getByRole("button", { name: "Add goal" }).click();
      await expect(editor(page)).toBeVisible();
      expect(await boxes(page)).toEqual(before);
    });

    test("an invalid Save keeps Save in view and focuses the first invalid field", async ({
      page,
    }) => {
      await page.getByRole("button", { name: "Add goal" }).click();
      await editor(page).getByRole("button", { name: "Save" }).click();
      await expect(editor(page).getByText("Required")).toBeVisible();
      await expect(editor(page).getByRole("button", { name: "Save" })).toBeInViewport();
      await expect(editor(page).getByLabel("Name")).toBeFocused();
      await editor(page).getByLabel("Name").fill("Bike");
      await editor(page).getByRole("button", { name: "Save" }).click();
      await expect(editor(page).getByLabel("Target", { exact: true })).toBeFocused();
      await expect(editor(page).getByRole("button", { name: "Save" })).toBeInViewport();
    });

    test("editing leaves empty fields empty", async ({ page }) => {
      await page.getByRole("button", { name: "Add goal" }).click();
      await editor(page).getByLabel("Name").fill("Bike");
      await editor(page).getByLabel("Target", { exact: true }).fill("500");
      await editor(page).getByRole("button", { name: "Save" }).click();
      await card(page, "Bike").getByRole("button", { name: "Bike" }).click();
      const panel = page.getByRole("complementary", { name: "Bike details" });
      await expect(panel.locator("[data-prop='Monthly plan'] .obj-empty")).toBeVisible();
      await expect(panel.locator("[data-prop='Target month'] .obj-empty")).toBeVisible();
    });
  });
}
