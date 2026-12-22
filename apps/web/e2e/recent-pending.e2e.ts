import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { expect, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const month = DEMO_TODAY.slice(0, 7);
const earlier = `${month}-02`;

/** The demo with one pending charge dated earlier in the month and nothing newer than it. */
const snapshot = () => {
  const demo = demoSnapshot();
  const charge = demo.transactions.find((t) => t.date.startsWith(month) && t.amountCents < 0);
  if (!charge) throw new Error("no charge to copy");
  const pending = {
    ...charge,
    id: "pending-earlier",
    merchant: "Synthetic Pending Cafe",
    date: earlier,
    amountCents: -1234,
    pending: true,
  };
  return { ...demo, transactions: [pending, ...demo.transactions.filter((t) => t.date < earlier)] };
};

for (const width of [1440, 390]) {
  test(`Recent keeps a pending charge on its own date at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await openLive(page, "/spending", {
      "GET /api/snapshot": (r) => r.fulfill({ json: snapshot() }),
    });
    const recent = page.locator(".recent");
    const day = recent.locator(".recent-day").filter({ hasText: "Synthetic Pending Cafe" });
    await expect(day.locator(".day-head")).toContainText("2");
    await expect(day.locator(".day-head")).not.toHaveText("Today");
    await expect(day.locator(".tag", { hasText: "Pending" })).toBeVisible();
    await recent.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("recent.png") });
  });
}
