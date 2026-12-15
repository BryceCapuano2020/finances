import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ timezoneId: "UTC" });

test.describe("activity groups", () => {
  test("five toggles of one setting collapse into one row with a count", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const group = page.locator(".act-group");
    await expect(group).toHaveCount(1);
    await expect(group).toContainText("Whole dollars");
    await expect(group.locator(".act-count")).toHaveText("5 changes");
    await expect(group.locator(".act-pill.old")).toHaveText("No");
    await expect(group.locator(".act-pill:not(.old)")).toHaveText("Yes");
    await expect(page.locator(".act-batch", { hasText: "Whole dollars" })).toHaveCount(0);
  });

  test("Details lists every entry", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const group = page.locator(".act-group");
    await expect(group.locator(".act-group-list")).toHaveCount(0);
    await group.getByRole("button", { name: "Details" }).click();
    await expect(group.locator(".act-group-list li")).toHaveCount(5);
    await expect(group.getByRole("button", { name: "Details" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  test("Undo restores the value from before the first change in one row", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const group = page.locator(".act-group");
    await group.getByRole("button", { name: "Undo Setting Whole dollars" }).click();
    await expect(group.locator(".act-chip")).toHaveText("Undone");
    await expect(group.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
    const undo = page.locator(".act-batch", { hasText: "Undo Setting Whole dollars" });
    await expect(undo).toHaveCount(1);
    await expect(undo.locator(".act-pill.old")).toHaveText("Yes");
    await expect(undo.locator(".act-pill:not(.old)")).toHaveText("No");
  });

  test("undoing the undo makes the group active again without a reload", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const group = page.locator(".act-group");
    await group.getByRole("button", { name: "Undo Setting Whole dollars" }).click();
    await expect(group.locator(".act-chip")).toHaveText("Undone");
    const undo = page.locator(".act-batch", { hasText: "Undo Setting Whole dollars" });
    await undo.getByRole("button", { name: /^Undo/ }).click();
    await expect(page.locator(".act-group")).toHaveCount(1);
    await expect(page.locator(".act-group .act-chip")).toHaveCount(0);
    await expect(page.locator(".act-group .act-count")).toHaveText("5 changes");
    await expect(
      page.locator(".act-group").getByRole("button", { name: "Undo Setting Whole dollars" }),
    ).toBeVisible();
  });
});
