import { expect, type Page, test } from "@playwright/test";

const range = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

// The clock is frozen, so the router's 200ms gap between address writes can never pass. The
// second and third picks are always deferred, and the reload always comes before the timer.
test("a range picked just before a reload is kept", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-19T12:00:00Z") });
  await page.goto("/?demo#/wealth");
  await range(page, "1M").waitFor();
  // An hour ahead, so a slow first load has not already passed the time to pause at.
  await page.clock.pauseAt(new Date("2026-12-19T13:00:00Z"));
  await range(page, "3M").click();
  await range(page, "6M").click();
  await range(page, "1M").click();
  await expect(range(page, "1M")).toHaveAttribute("aria-pressed", "true");
  expect(page.url(), "the last picks are still waiting to be written").toContain("range=3M");
  await page.reload();
  // A room that loads late is revealed by a React timer, which a frozen clock never fires.
  await page.clock.resume();
  await range(page, "1M").waitFor();
  await expect(range(page, "1M")).toHaveAttribute("aria-pressed", "true");
  await expect(range(page, "6M")).toHaveAttribute("aria-pressed", "false");
});
