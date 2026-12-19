import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("a range picked just before a reload is kept", async ({ page }) => {
  await openDemo(page, "/wealth");
  for (let i = 0; i < 20; i++) {
    await page.getByRole("button", { name: "3M", exact: true }).click();
    await page.getByRole("button", { name: "6M", exact: true }).click();
    await page.getByRole("button", { name: "3M", exact: true }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: "3M", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }
});
