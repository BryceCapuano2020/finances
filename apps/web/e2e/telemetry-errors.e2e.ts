import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const points = (page: Page) => page.evaluate(() => window.__ingotMetrics ?? []);
const sessionOf = (page: Page) => page.evaluate(() => sessionStorage.getItem("ingot-session"));

test("a runtime error records code, route, action and session without its message", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  await page.getByRole("button", { name: "Search" }).first().click();
  await page.evaluate(() => {
    setTimeout(() => {
      // Letters outside hex: a random id or a timing can never contain them by chance.
      throw new TypeError("private detail zqxj");
    });
  });

  // Wait for the thrown error itself: another client error can be recorded before it.
  const thrown = async () =>
    (await points(page)).find((p) => p.kind === "client-error" && p.errorClass === "TypeError");
  await expect.poll(thrown).toBeDefined();
  const session = await sessionOf(page);
  expect(await thrown()).toMatchObject({
    kind: "client-error",
    code: "js_error",
    surface: "window",
    errorClass: "TypeError",
    route: "/spending/transactions",
    action: "search.open",
    sessionId: session,
  });
  expect(JSON.stringify(await points(page))).not.toContain("zqxj");
});

test("actions and errors in one tab share a session id", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.getByRole("button", { name: "Search" }).first().click();
  await page.evaluate(() => {
    setTimeout(() => void Promise.reject(new RangeError("nope")));
  });
  await expect
    .poll(async () => (await points(page)).map((p) => p.kind))
    .toEqual(expect.arrayContaining(["client-error"]));
  expect((await points(page)).find((p) => p.kind === "client-error")?.code).toBe(
    "unhandled_rejection",
  );
  const session = await sessionOf(page);
  expect(session).toBeTruthy();
  for (const p of await points(page)) expect(p.sessionId).toBe(session);
});

test("every API request carries the session and a trace header", async ({ page }) => {
  const seen: Array<Record<string, string>> = [];
  await openLive(page, "/spending", {
    "GET /api/snapshot": async (r) => {
      seen.push(r.request().headers());
      await r.fulfill({ status: 500, contentType: "application/json", body: "{}" });
    },
  });
  await expect.poll(() => seen.length).toBeGreaterThan(0);
  const session = await sessionOf(page);
  for (const headers of seen) {
    expect(headers["x-ingot-session"]).toBe(session);
    expect(headers["x-ingot-trace"]).toMatch(/\S{8,}/);
  }
});
