import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { fakeGet, openLive, respond } from "./liveApi.ts";
import { defineReviewSwipeTests, swipe } from "./reviewSwipeSuite.ts";

defineReviewSwipeTests();

const touchDrag = async (page: Page, from: { x: number; y: number }, dx: number, dy: number) => {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", step: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: from.x + dx * step, y: from.y + dy * step }],
    });
  await send("touchStart", 0);
  for (let i = 1; i <= 10; i++) await send("touchMove", i / 10);
  await send("touchEnd", 1);
};

test.describe("real touch", () => {
  const start = async (page: Page, target: string) => {
    await openDemo(page, "/review");
    const box = await page.locator(target).first().boundingBox();
    if (!box) throw new Error("nothing to touch");
    return { x: box.x + 10, y: box.y + box.height / 2 };
  };

  test("a swipe that starts on Exclude confirms and excludes nothing", async ({ page }) => {
    const at = await start(page, ".rv-card [data-action='review.exclude']");
    await touchDrag(page, at, 220, 0);
    await expect(page.locator(".rv-progress .done")).toHaveCount(1);
    await expect(page.locator(".toast")).toHaveCount(1);
    await expect(page.locator(".toast")).toContainText("Confirmed");
  });

  test("a vertical drag on the card scrolls the page and confirms nothing", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    const at = await start(page, ".rv-card h2");
    await touchDrag(page, at, 4, -150);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(page.locator(".rv-progress .done")).toHaveCount(0);
  });
});

const gate = () => {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
};

test.describe("a swipe on a card that is still saving", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const card = (page: Page) => page.locator(".rv-card:not(.leaving)");
  const countCopies = (page: Page) =>
    page.evaluate(() => {
      document.body.dataset.copies = "0";
      new MutationObserver((changes) => {
        const added = changes
          .flatMap((c) => [...c.addedNodes])
          .filter((n) => n instanceof Element && n.matches(".rv-card.leaving"));
        document.body.dataset.copies = String(Number(document.body.dataset.copies) + added.length);
      }).observe(document.body, { childList: true, subtree: true });
    });
  const copies = (page: Page) => page.evaluate(() => document.body.dataset.copies);

  test("while its payback link saves, nothing flies off", async ({ page }) => {
    const link = gate();
    const categorised = (t: { categoryId: string | null }) => ({
      ...t,
      categoryId: t.categoryId ?? "gifts",
    });
    await openLive(page, "/review", {
      "GET /api/transactions": respond(
        200,
        (fakeGet("/api/transactions") as { categoryId: string | null }[]).map(categorised),
      ),
      "GET /api/snapshot": respond(200, {
        ...(fakeGet("/api/snapshot") as object),
        transactions: (fakeGet("/api/transactions") as { categoryId: string | null }[]).map(
          categorised,
        ),
      }),
      "POST /api/payback-links": async (route) => {
        await link.opened;
        await respond(200, {
          id: "link-1",
          chargeId: "charge",
          paybackId: "payback",
          confirmed: true,
        })(route);
      },
    });
    const match = card(page).locator("[data-payback-match]");
    await expect(card(page)).toBeVisible();
    for (let i = 0; i < 60 && !(await match.count()); i++) await page.keyboard.press("j");
    await match.click();
    await countCopies(page);
    await swipe(page, { dx: 200 });
    expect(await copies(page)).toBe("0");
    link.open();
    await expect(page.locator(".rv-progress .done")).toHaveCount(1);
  });

  test("back in Review while its undo saves, nothing flies off", async ({ page }) => {
    const undo = gate();
    let writes = 0;
    await openLive(page, "/review", {});
    await page.route("**/api/transactions/*", async (route) => {
      writes += 1;
      if (writes > 1) await undo.opened;
      await respond(200)(route);
    });
    const first = (await card(page).locator("h2").textContent()) ?? "";
    await card(page).getByRole("button", { name: "Exclude" }).click();
    await expect(card(page).locator("h2")).not.toHaveText(first);
    await page.clock.runFor(1000);
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => writes).toBe(2);
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    await tabs.getByRole("link", { name: "Budget" }).click();
    await expect(card(page)).toHaveCount(0);
    await tabs.getByRole("link", { name: /^Review/ }).click();
    await expect(card(page)).toBeVisible();
    await page.clock.runFor(1000);
    if ((await card(page).locator("h2").textContent()) !== first) await page.keyboard.press("k");
    await expect(card(page).locator("h2")).toHaveText(first);
    await countCopies(page);
    await swipe(page, { dx: 200 });
    expect(await copies(page)).toBe("0");
    undo.open();
  });
});

test("a swipe is timed as a confirm, even one that starts on Exclude", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDemo(page, "/review");
  const exclude = page.locator(".rv-card [data-action='review.exclude']");
  const box = await exclude.boundingBox();
  if (!box) throw new Error("nothing to touch");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await touchDrag(page, { x: box.x + 10, y: box.y + box.height / 2 }, 220, 0);
  await expect(page.locator(".rv-progress .done")).toHaveCount(1);
  const timed = () =>
    page.evaluate(async () => {
      await window.__ingotIdle?.();
      return (window.__ingotMetrics ?? []).flatMap((p) =>
        "action" in p && p.action.startsWith("review.") ? [p.action] : [],
      );
    });
  await expect.poll(timed).toEqual(["review.confirm"]);
});
