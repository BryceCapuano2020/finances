import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const CENTS = /\$[\d,]+\.\d\d/;
const showCents = (page: Page) => page.getByRole("switch", { name: "Show cents" });
const flip = (page: Page) => page.locator("label.switch", { hasText: "Show cents" }).click();
const txAmounts = (page: Page) => page.locator(".tx-main .num");
const planAmounts = (page: Page) => page.locator('section.card[aria-label="Flexible"] tbody .num');

const planChange = (page: Page) =>
  page.locator(".act-batch", { hasText: "Groceries" }).filter({ hasText: "$400" }).last();

const expectWhole = async (page: Page) => {
  await goTo(page, "/settings/activity");
  await expect(planChange(page)).toBeVisible();
  await expect(planChange(page)).not.toContainText(CENTS);
  await goTo(page, "/spending/transactions");
  await expect(txAmounts(page).first()).toBeVisible();
  for (const text of await txAmounts(page).allInnerTexts()) expect(text).not.toMatch(CENTS);
  await goTo(page, "/budget");
  await expect(planAmounts(page).first()).toBeVisible();
  for (const text of await planAmounts(page).allInnerTexts()) expect(text).not.toMatch(CENTS);
};

const expectCents = async (page: Page) => {
  await goTo(page, "/settings/activity");
  await expect(planChange(page)).toContainText("$400.00");
  await goTo(page, "/spending/transactions");
  await expect(txAmounts(page).first()).toHaveText(CENTS);
  await goTo(page, "/budget");
  await expect(planAmounts(page).filter({ hasText: CENTS }).first()).toBeVisible();
};

test("amounts show whole dollars until Show cents is on, and Undo turns it off", async ({
  page,
}) => {
  await openDemo(page, "/settings/display");
  await expect(showCents(page)).not.toBeChecked();
  await expectWhole(page);

  await goTo(page, "/settings/display");
  await flip(page);
  await expect(showCents(page)).toBeChecked();
  await expect(page.getByRole("status")).toContainText("Show cents on");
  await expectCents(page);

  await page.reload();
  await page.locator("main h1").waitFor();
  await expectCents(page);

  await goTo(page, "/settings/display");
  await flip(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(showCents(page)).toBeChecked();
  await flip(page);
  await expect(showCents(page)).not.toBeChecked();
  await expectWhole(page);
});

test("Show cents saves through the preferences endpoint", async ({ page }) => {
  const patches: unknown[] = [];
  let saved: Record<string, unknown> = {};
  await openLive(page, "/settings/display", {
    "GET /api/snapshot": (r) =>
      r.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ ...demoSnapshot(), preferences: saved }),
      }),
    "PATCH /api/preferences": async (r) => {
      patches.push(r.request().postDataJSON());
      saved = { ...saved, ...r.request().postDataJSON() };
      await respond(200, { preferences: [] })(r);
    },
  });
  await flip(page);
  await expect.poll(() => patches).toEqual([{ showCents: true }]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => patches).toEqual([{ showCents: true }, { showCents: false }]);
  await expect(showCents(page)).not.toBeChecked();
});

test("the Plan comparison is a saved preference", async ({ page }) => {
  await openDemo(page, "/budget");
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  await page.reload();
  await page.locator("main h1").waitFor();
  await expect(page.getByRole("button", { name: "Against plan", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await page.evaluate(() => localStorage.getItem("plan-compare"))).toBeNull();
});

test("Display sits after Activity and before Agents in the Settings sub-nav with no count", async ({
  page,
}) => {
  await openDemo(page, "/settings/display");
  await expect(page.locator("main h1")).toHaveText("Display");
  const nav = page.getByRole("navigation", { name: "Main" });
  const links = nav.locator('.nav-pages a[href*="#/settings/"]');
  const labels = await links.allInnerTexts();
  expect(labels.slice(-4).map((t) => t.trim())).toEqual(["Activity", "Display", "Agents", "Data"]);
  await expect(nav.getByRole("link", { name: "Display", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await openDemo(page, "/settings/connections");
  await expect(page.getByRole("switch", { name: "Show cents" })).toHaveCount(0);
});

test("on a phone the Settings sub-nav scrolls Display into view", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDemo(page, "/settings/display");
  const nav = page.getByRole("navigation", { name: "Settings" });
  const display = nav.getByRole("link", { name: "Display", exact: true });
  await expect(display).toBeInViewport();
  await expect
    .poll(async () => {
      const [link, box] = await Promise.all([display.boundingBox(), nav.boundingBox()]);
      return (link?.x ?? 0) + (link?.width ?? 0) <= (box?.x ?? 0) + (box?.width ?? 0) + 1;
    })
    .toBe(true);
  await expect(display).toHaveAttribute("aria-current", "page");
});

const signedCents = (text: string) =>
  Math.round(Number(text.replace(/[^0-9.]/g, "")) * 100) * (text.trim().startsWith("+") ? -1 : 1);

test("every Transactions day total rounds its exact sum once, within half a dollar per row of the row sum (numbers-agree check 8)", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  await expect(page.locator(".tx-block").first()).toBeVisible();
  const days = await page.evaluate(() =>
    [...document.querySelectorAll("section")]
      .filter((day) => day.querySelector(".tx-block"))
      .map((day) => ({
        head: day.querySelector(".day-head .num")?.textContent ?? "",
        rows: [
          ...[...day.querySelectorAll('.tx-block[data-counted="amount"] .num.r')].map(
            (el) => el.firstChild?.textContent ?? "",
          ),
          ...[
            ...day.querySelectorAll('.tx-block[data-counted="net"] .net-line span:last-child'),
          ].map((el) => el.textContent ?? ""),
        ],
      })),
  );
  expect(days.length).toBeGreaterThan(5);
  for (const { head, rows } of days) {
    const shown = rows.map(signedCents);
    for (const c of shown) expect(Math.abs(c % 100)).toBe(0);
    const total = shown.reduce((sum, c) => sum + c, 0);
    const dayTotal = head === "" ? 0 : signedCents(head);
    expect(Math.abs(dayTotal % 100)).toBe(0);
    expect(Math.abs(dayTotal - total), `${head} vs ${rows.join(" ")}`).toBeLessThanOrEqual(
      50 * rows.length,
    );
  }
});
