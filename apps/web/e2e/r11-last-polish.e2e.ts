import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ viewport: { width: 1440, height: 900 } });

test("a goal on its target month shows one Target month row with a check", async ({ page }) => {
  await openDemo(page, "/plan/goals");
  const card = page.getByRole("region", { name: "Down payment" });
  await expect(card.getByText("Target date")).toHaveCount(0);
  await expect(card.getByText("Target month")).toHaveCount(1);
  await expect(card.getByText("Projected")).toHaveCount(0);
  await expect(card.locator(".goal-on-time")).toBeVisible();
});

test("a goal off its target month keeps both rows", async ({ page }) => {
  await openDemo(page, "/plan/goals");
  const card = page.getByRole("region", { name: "Trip fund" });
  await expect(card.getByText("Target month")).toHaveCount(1);
  await expect(card.getByText("Projected")).toHaveCount(1);
});

for (const index of [0, 2, 5]) {
  test(`the transaction drawer fits whole beside row ${index + 1}`, async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.locator(".tx-main").nth(index).click();
    const drawer = page.locator(".drawer");
    await expect(drawer).toBeVisible();
    const reviewed = drawer.getByRole("button", { name: "Reviewed" });
    const measure = () =>
      page.evaluate(() => {
        const rect = (selector: string) =>
          document.querySelector(selector)?.getBoundingClientRect();
        const row = rect(".tx-block.sel");
        const card = rect(".drawer");
        const control = [...document.querySelectorAll(".drawer button")]
          .find((b) => b.textContent?.trim() === "Reviewed")
          ?.getBoundingClientRect();
        const el = document.querySelector(".drawer") as HTMLElement;
        if (!row || !card || !control) return null;
        return {
          overlaps:
            row.left < card.right &&
            card.left < row.right &&
            row.top < card.bottom &&
            card.top < row.bottom,
          cardBottom: card.bottom,
          controlBottom: control.bottom,
          controlTop: control.top,
          clipped: el.scrollHeight > el.clientHeight + 1,
          viewport: window.innerHeight,
        };
      });
    await expect
      .poll(async () => {
        const m = await measure();
        return (
          m !== null &&
          !m.overlaps &&
          !m.clipped &&
          m.cardBottom <= m.viewport &&
          m.controlTop >= 0 &&
          m.controlBottom <= m.cardBottom
        );
      })
      .toBe(true);
    await expect(reviewed).toBeInViewport({ ratio: 1 });
  });
}
