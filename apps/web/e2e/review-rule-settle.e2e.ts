import type { ActionPoint } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const SLOW_MS = 40;
const WRITE_MS = 400;
const ROUNDS = 3;

const reviewWrites = async (page: Page, timed: boolean) => {
  const beacons: ActionPoint[] = [];
  // Event timing runs on the browser's own timeline, so keep performance.now and timers real.
  await openLive(page, "/review", { "PATCH /api/transactions/*": respond(200) }, "shifted");
  await page.route("**/api/**", async (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname === "/api/metrics") {
      const body = r.request().postData();
      if (body) beacons.push(...(JSON.parse(body) as ActionPoint[]));
      return r.fulfill({ status: 204 });
    }
    if (r.request().method() !== "GET") await new Promise((done) => setTimeout(done, WRITE_MS));
    return r.fallback();
  });
  await page.locator("main h1").waitFor();
  const title = page.locator(".rv-card h2");
  const foot = page.locator(".rv-foot");
  const changes = async (act: () => Promise<void>) => {
    const before = await title.innerText();
    await act();
    await expect(title).not.toHaveText(before);
  };
  await changes(() => foot.getByRole("button", { name: "Next" }).click());
  await changes(() => foot.getByRole("button", { name: "Next" }).click());
  await page.evaluate((ms) => {
    for (const type of ["click", "keydown"])
      document.addEventListener(
        type,
        () => {
          const until = performance.now() + ms;
          while (performance.now() < until);
        },
        true,
      );
  }, SLOW_MS);
  for (let round = 0; round < ROUNDS; round++) {
    await changes(() => page.keyboard.press("r"));
    await changes(() => foot.getByRole("button", { name: "Undo" }).click());
  }
  await expect
    .poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
      return beacons.filter((p) => p.requests > 0).length;
    })
    .toBeGreaterThan(0);
  for (const point of beacons.filter((p) => p.requests > 0)) {
    expect(point.backgroundRequests, point.action).toBe(point.requests);
    if (timed) expect(point.settledMs, point.action).toBeLessThan(WRITE_MS);
  }
};

test("review writes are background requests", async ({ page }) => reviewWrites(page, false));

test("review writes never hold the settled time", { tag: "@timing" }, async ({ page }) =>
  reviewWrites(page, true),
);
