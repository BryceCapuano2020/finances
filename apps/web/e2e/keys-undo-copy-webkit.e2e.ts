import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ browserName: "webkit" });

test("WebKit: the shortcut sheet says Undo works while the Undo toast shows (#569)", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  await page.keyboard.press("?");
  const sheet = page.locator('[role="dialog"][aria-label="Keyboard shortcuts"]');
  await expect(sheet).toContainText("Undo while the toast shows");
});
