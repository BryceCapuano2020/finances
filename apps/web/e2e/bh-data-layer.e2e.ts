import { expect, type Page, type Route, test } from "@playwright/test";
import { demoNetWorth, demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

test("a slow saved edit survives a second edit that fails (#445)", async ({ page }) => {
  const stored = new Map<string, Record<string, unknown>>();
  await openLive(page, "/spending?view=cashflow", {
    "GET /api/snapshot": (r) => {
      const snap = demoSnapshot();
      snap.transactions = snap.transactions.map((t) => ({ ...t, ...stored.get(t.id) }));
      return r.fulfill(json(snap));
    },
  });
  // The shared router matches exact paths, so serve the PATCHes with a pattern route.
  await page.route("**/api/transactions/*", async (r: Route) => {
    if (r.request().method() !== "PATCH") return r.fallback();
    const id = new URL(r.request().url()).pathname.split("/").pop() ?? "";
    const body = r.request().postDataJSON() as Record<string, unknown>;
    if ("reviewed" in body) {
      await wait(1500);
      stored.set(id, { ...stored.get(id), ...body });
      return r.fulfill(json({}));
    }
    return r.fulfill({ status: 500, ...json({ error: "boom" }) });
  });
  await page.reload();
  await page.getByRole("button", { name: "Categories" }).click();
  await page.locator('.sankey-node[data-id="cat:groceries"]').click();
  await page.locator(".flow-tx [data-tx-open]").first().click();
  const drawer = page.locator(".drawer");
  const reviewed = drawer.getByRole("button", { name: "Reviewed" });
  const was = (await reviewed.getAttribute("aria-pressed")) === "true";
  await reviewed.click();
  await wait(100);
  await drawer.getByRole("button", { name: "Exclude from reports" }).click();
  await wait(2500);
  await expect(reviewed).toHaveAttribute("aria-pressed", String(!was));
});

const offlineDisplay = async (page: Page) => {
  let offline = false;
  await openLive(page, "/settings/display", {
    "PATCH /api/preferences": (r) =>
      offline ? r.abort("internetdisconnected") : r.fulfill(json({})),
    "GET /api/snapshot": (r) =>
      offline ? r.abort("internetdisconnected") : r.fulfill(json(demoSnapshot())),
  });
  await page.locator("main h1").first().waitFor();
  offline = true;
};

test("an offline preference save stays on Display, reverts and shows an error (#477)", async ({
  page,
}) => {
  await offlineDisplay(page);
  const cents = page.getByRole("switch", { name: "Show cents" });
  const was = await cents.isChecked();
  await page.locator("label.switch", { hasText: "Show cents" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(page.getByText("Can't load")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Display" })).toBeVisible();
  expect(await cents.isChecked()).toBe(was);
});

const netWorthOverride =
  (slowOff: boolean, fail = false) =>
  async (r: Route) => {
    if (fail && new URL(r.request().url()).searchParams.get("backfill") !== "1") {
      return r.fulfill({ status: 500, ...json({ error: "boom" }) });
    }
    const on = new URL(r.request().url()).searchParams.get("backfill") === "1";
    if (slowOff && !on) await wait(1500);
    return r.fulfill(json(demoNetWorth(on)));
  };

test("a slow OFF answer does not overwrite the later ON figures (#462)", async ({ page }) => {
  await openLive(page, "/wealth", { "GET /api/net-worth": netWorthOverride(false) });
  const chip = page.locator("section.networth .networth-head .stat-line");
  const baseline = await chip.innerText();
  await page.close();
  const next = await page.context().newPage();
  await openLive(next, "/wealth", { "GET /api/net-worth": netWorthOverride(true) });
  const toggle = next.locator("label.switch").first();
  await toggle.click();
  await toggle.click();
  await next.waitForTimeout(2500);
  await expect(next.locator("input[role=switch]")).toBeChecked();
  expect(await next.locator("section.networth .networth-head .stat-line").innerText()).toBe(
    baseline,
  );
});

test("a failed backfill toggle reverts the switch and shows an error (#462)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openLive(page, "/wealth", { "GET /api/net-worth": netWorthOverride(false, true) });
  const sw = page.locator("input[role=switch]");
  await expect(sw).toBeChecked();
  await page.locator("label.switch").first().click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(sw).toBeChecked();
  expect(errors).toEqual([]);
});

test("a failed bank list shows a load failure with Retry, not No banks (#478)", async ({
  page,
}) => {
  let fail = true;
  await openLive(page, "/settings/connections", {
    "GET /api/plaid/items": (r) =>
      fail ? respond(500, { error: "internal" })(r) : r.fulfill(json({ items: [] })),
  });
  await page.locator("main h1").first().waitFor();
  await expect(page.getByText("No banks")).toHaveCount(0);
  await expect(page.getByText("Can't load banks")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Can't load banks")).toHaveCount(0);
  await expect(page.getByText("No banks")).toBeVisible();
});

test("a failed performance request leaves a message in the Performance area (#479)", async ({
  page,
}) => {
  await openLive(page, "/wealth", {
    "GET /api/investments/performance": respond(500, { error: "synthetic failure" }),
  });
  const section = page.locator('section[aria-label="Investment performance"]');
  await expect(section.getByRole("heading", { name: "Performance" })).toBeVisible();
  await expect(section.locator("p.neg")).toBeVisible();
});
