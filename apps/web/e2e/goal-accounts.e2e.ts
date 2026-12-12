import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test.describe(`goal accounts at ${size.width}`, () => {
    test.use({ viewport: size });

    test("saved follows a linked account", async ({ page }) => {
      await openDemo(page, "/plan/goals");
      const card = page.getByRole("region", { name: "Emergency fund" });
      await expect(card).toContainText("$16,800");
      await card.getByRole("button", { name: "Edit" }).click();
      await page.getByRole("checkbox", { name: "Example Bank 1001" }).check();
      await expect(page.getByRole("checkbox", { name: "Monarch history" })).toHaveCount(0);
      await page.getByRole("button", { name: "Save" }).click();
      await expect(card).toContainText("$14,800");
      await expect(card.getByText("Projected")).toBeVisible();
    });

    test("a goal at its target shows Done", async ({ page }) => {
      await openDemo(page, "/plan/goals");
      const card = page.getByRole("region", { name: "New laptop" });
      await expect(card.getByText("Done")).toBeVisible();
      await expect(card.getByText("Projected")).toHaveCount(0);
      await expect(card).not.toContainText("%");
      await expect(card).not.toContainText("a month");
      const chip = await card.getByText("Done").boundingBox();
      expect(chip?.width ?? 999).toBeLessThan(120);
    });

    test("a goal without accounts shows a projection", async ({ page }) => {
      await openDemo(page, "/plan/goals");
      const card = page.getByRole("region", { name: "Trip fund" });
      await expect(card).toContainText("Projected");
      await expect(card).toContainText("Oct 2031");
    });
  });
}
