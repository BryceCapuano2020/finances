import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const later = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("double-clicking Save on a new rule posts exactly once (#452)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const posts: string[] = [];
  let n = 0;
  await openLive(page, "/settings/rules", {
    "POST /api/rules": async (r) => {
      posts.push(r.request().url());
      await later(800);
      n += 1;
      return respond(201, {
        id: `rule-new-${n}`,
        criteria: { merchant: { op: "eq", value: "Hunt Cafe" } },
        actions: { hide: true },
      })(r);
    },
  });
  await page.getByRole("button", { name: "New rule" }).click();
  const editor = page.getByRole("complementary", { name: "New rule" });
  await editor.getByLabel("Merchant", { exact: true }).fill("Hunt Cafe");
  await editor.getByRole("button", { name: /^Add action/ }).click();
  await page
    .locator(".menu-popover")
    .getByRole("button", { name: /^Hide from spending/ })
    .click();
  await editor.getByRole("button", { name: "Save", exact: true }).dblclick();
  await page.waitForTimeout(1500);
  expect(posts.length).toBe(1);
});

test("Undo during an in-flight confirm leaves the server undone (#457)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const server = new Map<string, Record<string, unknown>>();
  let saved = 0;
  let sent = 0;
  await openLive(page, "/review", {
    "GET /api/snapshot": (r) => {
      const snap = demoSnapshot();
      snap.transactions = snap.transactions.map((t) => {
        const merged: Record<string, unknown> = { ...t, ...(server.get(t.id) ?? {}) };
        if (server.has(t.id) && !("countAsSpending" in (server.get(t.id) ?? {})))
          delete merged.countAsSpending;
        return merged as typeof t;
      });
      return r.fulfill({ contentType: "application/json", body: JSON.stringify(snap) });
    },
  });
  await page.route("**/api/transactions/**", async (r) => {
    if (r.request().method() !== "PATCH") return r.fallback();
    const id = r.request().url().split("/").pop() as string;
    const body = JSON.parse(r.request().postData() ?? "{}");
    await later(sent++ === 0 ? 1500 : 0);
    // The real server stores null as "unset", so the field leaves the snapshot.
    const merged = { ...(server.get(id) ?? {}), ...body };
    server.set(id, merged);
    saved += 1;
    if (body.countAsSpending === null) delete merged.countAsSpending;
    return r.fulfill({ contentType: "application/json", body: "{}" });
  });
  await page.waitForSelector(".rv-card");
  const first = await page.locator(".rv-card").first().innerText();
  await expect(page.locator(".rv-count")).toContainText("to review");
  const before = await page.locator(".rv-count").innerText();
  await page.keyboard.press("e");
  await page.locator(".rv-undo").click();
  await expect.poll(() => saved, { timeout: 15_000 }).toBe(2);
  await page.reload();
  await page.waitForSelector(".rv-card");
  await expect(page.locator(".rv-count")).toHaveText(before);
  expect(await page.locator(".rv-card").first().innerText()).toBe(first);
});

test("a failed Customize save is handled, not an unhandled rejection (#475)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openLive(page, "/spending", { "PATCH /api/preferences": respond(500, { error: "boom" }) });
  await page.locator("main h1").first().waitFor();
  await page.getByRole("button", { name: "Customize" }).click();
  const difference = page.getByRole("radio", { name: "Difference only" });
  await difference.click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(difference).not.toBeChecked();
  expect(errors).toEqual([]);
});

test("the last Customize choice survives racing saves and a reload (#476)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const stored: Record<string, unknown> = {};
  let saved = 0;
  await openLive(page, "/spending", {
    "PATCH /api/preferences": async (r) => {
      const body = JSON.parse(r.request().postData() ?? "{}");
      await later(body.spendingChart === "difference" ? 1500 : 0);
      Object.assign(stored, body);
      saved += 1;
      return r.fulfill({ contentType: "application/json", body: "{}" });
    },
    "GET /api/snapshot": (r) => {
      const s = demoSnapshot();
      s.preferences = { ...(s.preferences ?? {}), ...stored };
      return r.fulfill({ contentType: "application/json", body: JSON.stringify(s) });
    },
  });
  await page.locator("main h1").first().waitFor();
  await page.getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: "Difference only" }).check();
  await page.getByRole("radio", { name: "Flexible only" }).check();
  await expect.poll(() => saved, { timeout: 15_000 }).toBe(2);
  await page.reload();
  await page.locator("main h1").first().waitFor();
  await page.getByRole("button", { name: "Customize" }).click();
  await expect(page.getByRole("radio", { name: "Flexible only" })).toBeChecked();
});
