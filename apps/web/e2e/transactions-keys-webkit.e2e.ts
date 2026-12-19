import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ browserName: "webkit" });

test("after many j presses with the panel open, Escape closes it and a click opens a row", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-main").first().click();
  await expect(page.locator(".drawer")).toBeVisible();
  for (let i = 0; i < 60; i++) await page.keyboard.press(i % 4 === 3 ? "k" : "j");
  await page.keyboard.press("Escape");
  await expect(page.locator(".drawer")).toHaveCount(0);
  const row = page.locator("[data-tx-id]").nth(5);
  const id = await row.getAttribute("data-tx-id");
  await row.locator(".tx-main").click();
  await expect(page.locator(".drawer")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`[?&]tx=${id}(&|$)`));
  expect(errors).toEqual([]);
});
