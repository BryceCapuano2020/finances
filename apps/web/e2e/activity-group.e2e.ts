import type { ChangeBatch } from "@finances/core";
import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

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
    await expect(group.locator(".act-undone-label")).toHaveText("Undone");
    await expect(group.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
    await expect(page.locator(".act-batch", { hasText: "Setting Whole dollars" })).toHaveCount(0);
    await expect(page.locator(".act-group")).toHaveCount(1);
  });

  test("an undone goal group shows Undone with no Redo or Undo", async ({ page }) => {
    const goalEdit = (id: string, at: string, before: string, after: string): ChangeBatch => ({
      id,
      at,
      actor: { kind: "user" },
      undoneBy: "u1",
      rows: [{ entity: "goal", entityId: "g1", field: "name", before, after, label: after }],
    });
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) =>
        r.fulfill({
          json: {
            batches: [
              {
                id: "u1",
                at: "2030-12-10T08:00:00Z",
                actor: { kind: "user" },
                undoes: "c2",
                rows: [],
              },
              goalEdit("c2", "2030-12-09T08:00:00Z", "Trip 2", "Trip 3"),
              goalEdit("c1", "2030-12-09T07:00:00Z", "Trip", "Trip 2"),
            ],
            next: null,
          },
        }),
    });
    const group = page.locator(".act-group");
    await expect(group).toHaveCount(1);
    await expect(group.locator(".act-undone-label")).toHaveText("Undone");
    await expect(group.getByRole("button", { name: /^(Redo|Undo)/ })).toHaveCount(0);
  });

  test("Redo makes the group active again without a reload", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const group = page.locator(".act-group");
    await group.getByRole("button", { name: "Undo Setting Whole dollars" }).click();
    await expect(group.locator(".act-undone-label")).toHaveText("Undone");
    await group.getByRole("button", { name: "Redo Setting Whole dollars" }).click();
    await expect(page.locator(".act-group")).toHaveCount(1);
    await expect(page.locator(".act-group .act-undone")).toHaveCount(0);
    await expect(page.locator(".act-group .act-count")).toHaveText("5 changes");
    await expect(page.locator(".act-batch", { hasText: "Setting Whole dollars" })).toHaveCount(0);
    await expect(
      page.locator(".act-group").getByRole("button", { name: "Undo Setting Whole dollars" }),
    ).toBeVisible();
  });
});
