import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("removing a bank asks first", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  const items = page.locator(".card .line");
  const count = await items.count();
  const messages: string[] = [];
  page.once("dialog", (d) => {
    messages.push(d.message());
    d.dismiss();
  });
  await page.getByRole("button", { name: "Remove" }).first().click();
  expect(messages[0]).toMatch(/Remove /);
  await expect(items).toHaveCount(count);
});
