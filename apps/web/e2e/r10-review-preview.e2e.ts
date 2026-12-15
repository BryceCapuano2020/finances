import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: import("@playwright/test").Page) => page.locator(".rv-card").first();

test.describe("review effect preview", () => {
  test("shows on hover and focus only, then goes away", async ({ page }) => {
    await openDemo(page, "/review");
    const exclude = card(page).getByRole("button", { name: /Exclude/ });
    await expect(page.locator(".rv-effect")).toHaveCount(0);
    await exclude.hover();
    await expect(page.locator(".rv-effect")).toHaveCount(1);
    await expect(page.locator(".rv-effect")).toHaveAttribute(
      "aria-label",
      /Spent from .*\$.* to \$/,
    );
    await page.mouse.move(0, 0);
    await expect(page.locator(".rv-effect")).toHaveCount(0);
    await card(page)
      .getByRole("button", { name: /Confirm/ })
      .focus();
    await expect(page.locator(".rv-effect")).toHaveCount(1);
    await page.locator("main h1").focus();
    await expect(page.locator(".rv-effect")).toHaveCount(0);
  });

  test("excluding a counted charge changes the figure it previews", async ({ page }) => {
    await openDemo(page, "/review");
    let changed = false;
    for (let i = 0; i < 40 && !changed; i++) {
      await card(page)
        .getByRole("button", { name: /Exclude/ })
        .hover();
      const label = (await page.locator(".rv-effect").getAttribute("aria-label")) ?? "";
      const [from, to] = label.replace("Spent from ", "").split(" to ");
      changed = from !== to;
      if (!changed) await page.keyboard.press("j");
    }
    expect(changed).toBe(true);
  });

  test("category keys preview too", async ({ page }) => {
    await openDemo(page, "/review");
    for (let i = 0; i < 40 && !(await card(page).locator(".rv-pick").count()); i++)
      await page.keyboard.press("j");
    await card(page).locator(".rv-pick").first().hover();
    await expect(page.locator(".rv-effect")).toHaveCount(1);
  });

  test("the finished state shows figures only", async ({ page }) => {
    await openDemo(page, "/review");
    for (let i = 0; i < 60 && (await card(page).locator("h2").count()); i++) {
      if (await card(page).locator(".rv-pick").count()) await page.keyboard.press("1");
      else if (await card(page).locator(".rv-chip", { hasText: "Refund" }).count())
        await page.keyboard.press("x");
      else await page.keyboard.press("e");
      await page.waitForTimeout(450);
    }
    const done = page.locator(".rv-done");
    await expect(done.locator(".label")).toHaveText(["Reviewed", "Spent"]);
    await expect(done).not.toContainText("All reviewed");
  });
});
