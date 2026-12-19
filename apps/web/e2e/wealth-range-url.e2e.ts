import { expect, test } from "@playwright/test";

const range = (page: import("@playwright/test").Page, name: string) =>
  page.getByRole("button", { name, exact: true });

// A slow reload under load can take seconds. The system time jumps a minute while the write timer
// stays paused, so the reload comes late and before the deferred write, with no real waiting.
test("picking a range writes it to the URL by replace and a reload restores it", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-19T12:00:00Z") });
  await page.goto("/?demo#/wealth");
  await page.locator("main h1").waitFor();
  await page.clock.pauseAt(new Date("2026-12-19T12:05:00Z"));
  const entries = await page.evaluate(() => window.history.length);
  for (const pick of ["6M", "3M", "1M"]) {
    await range(page, pick).click();
    await expect(range(page, pick)).toHaveAttribute("aria-pressed", "true");
  }
  expect(
    page.url(),
    "the last picks are still waiting to be written",
  ).toContain("range=6M");
  await page.clock.setSystemTime(new Date("2026-12-19T12:06:00Z"));
  await page.reload();
  await expect(range(page, "1M")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/range=1M$/);
  expect(await page.evaluate(() => window.history.length)).toBe(entries);
});
