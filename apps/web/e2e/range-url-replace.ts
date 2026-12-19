import { expect, type Page } from "@playwright/test";
import { openDemo } from "./helpers.ts";

// The address bar write for a range can be deferred (see router.ts), so this waits on the URL
// itself and never reads it right after a click. Whether the second pick lands inside the
// deferral gap or after it, the end state is the same.
export const rangeWritesUrlByReplace = async (page: Page): Promise<void> => {
  await openDemo(page, "/wealth");
  const range = (name: string) => page.getByRole("button", { name, exact: true });
  const url = (name: string) => new RegExp(`#/wealth\\?.*range=${name}(&|$)`);
  const entries = await page.evaluate(() => window.history.length);

  await range("6M").click();
  await expect(range("6M")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(url("6M"));

  await range("3M").click();
  await expect(range("3M")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(range("3M")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(url("3M"));
  expect(await page.evaluate(() => window.history.length)).toBe(entries);
};
