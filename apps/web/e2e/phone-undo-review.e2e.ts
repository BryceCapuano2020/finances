import { expect, type Page, test } from "@playwright/test";
import { pick } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ viewport: { width: 390, height: 844 } });

const countRequests = (page: Page, method: string, path: RegExp) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    const { pathname } = new URL(r.url());
    if (r.method() === method && path.test(pathname)) sent.push(pathname);
  });
  return sent;
};

test("a merge nobody undoes is sent when its toast expires", async ({ page }) => {
  await openLive(page, "/settings/categories");
  const merges = countRequests(page, "POST", /\/api\/categories\/.+\/merge$/);
  await page.getByRole("button", { name: "Pets", exact: true }).click();
  const drawer = page.locator(".drawer");
  await pick(drawer, "Merge into", "Shopping");
  await drawer.getByRole("button", { name: "Merge", exact: true }).click();
  const toast = page.getByText("Merged Pets into Shopping");
  await expect(toast).toBeVisible();
  // The pointer is still where Merge was, and a toast under it stays up.
  await page.mouse.move(0, 0);
  await page.clock.runFor(6000);
  await expect(toast).toBeVisible();
  expect(merges).toHaveLength(0);
  await page.clock.runFor(5000);
  await expect(toast).toHaveCount(0);
  await expect.poll(() => merges.length).toBe(1);
  await page.clock.runFor(30_000);
  expect(merges).toHaveLength(1);
});

// The next card can be a payback too, with its match where this one was, so count what was sent.
test("a double click on the payback match confirms one row", async ({ page }) => {
  await openLive(page, "/review", {
    "POST /api/payback-links": respond(200, {
      id: "link-1",
      chargeId: "charge",
      paybackId: "payback",
      confirmed: true,
    }),
  });
  const links = countRequests(page, "POST", /\/api\/payback-links$/);
  const writes = countRequests(page, "PATCH", /\/api\/transactions\//);
  const match = page.locator(".rv-card:not(.leaving) [data-payback-match]");
  const card = page.locator(".rv-card:not(.leaving)");
  await expect(card).toBeVisible();
  for (let i = 0; i < 60 && !(await match.count()); i++) await page.keyboard.press("j");
  await match.dblclick();
  await expect(page.locator(".rv-progress .done")).toHaveCount(1);
  await expect.poll(() => writes.length).toBe(1);
  await expect(page.locator(".toast")).toHaveCount(1);
  await page.clock.runFor(2000);
  await expect(page.locator(".rv-progress .done")).toHaveCount(1);
  expect(links).toHaveLength(1);
  expect(writes).toHaveLength(1);
});

// The link is saved before the card moves on, so a slow connection leaves the card on screen for
// a second click or another key.
for (const again of ["click", "p", "x", "1", "e"] as const)
  test(`${again} on a payback card still saving changes one row`, async ({ page }) => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await openLive(page, "/review", {
      "POST /api/payback-links": async (route) => {
        await held;
        const { chargeId, paybackId } = route.request().postDataJSON();
        await respond(200, { id: `link-${paybackId}`, chargeId, paybackId, confirmed: true })(
          route,
        );
      },
    });
    const links = countRequests(page, "POST", /\/api\/payback-links$/);
    const writes = countRequests(page, "PATCH", /\/api\/transactions\//);
    const match = page.locator(".rv-card:not(.leaving) [data-payback-match]");
    await expect(page.locator(".rv-card:not(.leaving)")).toBeVisible();
    for (let i = 0; i < 60 && !(await match.count()); i++) await page.keyboard.press("j");
    if (again === "click") {
      // Far enough apart that the two are not taken for one double tap.
      await match.click({ position: { x: 4, y: 4 } });
      await match.click({ position: { x: 40, y: 4 } });
    } else {
      await page.keyboard.press("p");
      await page.keyboard.press(again);
    }
    answer();
    await expect.poll(() => writes.length).toBe(1);
    await expect(page.locator(".toast")).toHaveCount(1);
    await page.clock.runFor(2000);
    await expect(page.locator(".rv-progress .done")).toHaveCount(1);
    await expect(page.locator(".rv-pop")).toHaveCount(0);
    expect(links).toHaveLength(1);
    expect(writes).toHaveLength(1);
  });
