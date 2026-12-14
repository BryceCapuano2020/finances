import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("the Review row looks like the other rows and shows a dot while items wait", async ({
  page,
}) => {
  await openDemo(page, "/spending");
  const nav = page.getByRole("navigation", { name: "Main" });
  const background = (name: RegExp) =>
    nav.getByRole("link", { name }).evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.mouse.move(700, 5);
  await page.waitForTimeout(400);
  expect(await background(/^Review/)).toBe(await background(/^Wealth/));
  await expect(nav.getByRole("link", { name: /^Review/ }).locator(".room-dot")).toBeVisible();
});
