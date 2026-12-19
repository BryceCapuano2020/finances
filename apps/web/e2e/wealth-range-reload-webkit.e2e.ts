import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ browserName: "webkit" });

test("WebKit keeps a range picked right before a reload", async ({ page, browserName }) => {
  expect(browserName).toBe("webkit");
  await openDemo(page, "/wealth");
  const range = (name: string) => page.getByRole("button", { name, exact: true });
  await range("6M").click();
  await range("3M").click();
  await page.reload();
  await expect(range("3M")).toHaveAttribute("aria-pressed", "true");
  await range("1M").click();
  await range("3M").click();
  await page.reload();
  await expect(range("3M")).toHaveAttribute("aria-pressed", "true");
});
