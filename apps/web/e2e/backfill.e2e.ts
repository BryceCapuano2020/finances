import { expect, type Page, type Route, test } from "@playwright/test";
import { openDemo, settledText } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const toggle = (page: Page) =>
  page.getByRole("switch", { name: /Include accounts before they connected/ });
const line = (page: Page) =>
  page.locator('[aria-label="Net worth"] .hchart-line').getAttribute("d");

const chartEnd = async (page: Page): Promise<string> => {
  await page.locator('[aria-label="Net worth"] .hchart svg').scrollIntoViewIfNeeded();
  const box = (await page.locator('[aria-label="Net worth"] .hchart svg').boundingBox())!;
  await page.mouse.move(box.x + box.width - 8, box.y + 60);
  const text = await settledText(
    page.locator('[aria-label="Net worth"] .hchart-tip strong').first(),
  );
  await page.mouse.move(0, 0);
  return text;
};

const tileValue = (page: Page): Promise<string> =>
  settledText(page.locator(".tile").filter({ hasText: "Net worth" }).locator(".value"));

for (const route of ["/wealth"]) {
  test.describe(`backfill toggle on ${route}`, () => {
    test("is on by default and changes the series", async ({ page }) => {
      await openDemo(page, route);
      await page
        .locator('[aria-label="Net worth"]')
        .getByRole("button", { name: "ALL", exact: true })
        .click();
      await expect(toggle(page)).toBeChecked();
      const withBackfill = await line(page);
      await toggle(page).setChecked(false, { force: true });
      await expect(toggle(page)).not.toBeChecked();
      await expect.poll(() => line(page)).not.toBe(withBackfill);
    });

    test("is remembered across a reload", async ({ page }) => {
      await openDemo(page, route);
      await toggle(page).setChecked(false, { force: true });
      await page.reload();
      await page.locator("main").waitFor();
      await expect(toggle(page)).not.toBeChecked();
    });
  });
}

test("the tile equals the chart end both ways", async ({ page }) => {
  await openDemo(page, "/wealth");
  for (const on of [true, false]) {
    await toggle(page).setChecked(on, { force: true });
    await expect(toggle(page)).toBeChecked({ checked: on });
    await expect.poll(() => chartEnd(page)).toBe(await tileValue(page));
  }
});

test("an off choice kept in the browser moves to the preference once", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) localStorage.setItem("finances-backfill", "false");
    sessionStorage.setItem("seeded", "1");
  });
  const sent: unknown[] = [];
  await openLive(page, "/wealth", {
    "PATCH /api/preferences": (r) => {
      sent.push(r.request().postDataJSON());
      return respond(200, { preferences: [] })(r);
    },
  });
  await expect(toggle(page)).toBeVisible();
  await page.reload();
  await expect(toggle(page)).toBeVisible();
  expect(sent).toEqual([{ netWorthBackfill: false }]);
  expect(await page.evaluate(() => localStorage.getItem("finances-backfill"))).toBeNull();
});

const offline = (r: Route) => r.abort();

test("an offline toggle leaves the switch where the server has it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openLive(page, "/wealth", {});
  await expect(toggle(page)).toBeChecked();
  await page.route("**/api/**", offline);
  await page.locator("label.switch").first().click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(toggle(page)).toBeChecked();
  expect(errors).toEqual([]);
});

test("a choice made after a failed move is not overwritten by the old copy", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) localStorage.setItem("finances-backfill", "false");
    sessionStorage.setItem("seeded", "1");
  });
  let down = true;
  const sent: unknown[] = [];
  await openLive(page, "/wealth", {
    "PATCH /api/preferences": (r) => {
      if (down) return respond(500, { error: "down" })(r);
      sent.push(r.request().postDataJSON());
      return respond(200, { preferences: [] })(r);
    },
  });
  await expect(toggle(page)).toBeVisible();
  down = false;
  await page.locator("label.switch").first().click();
  await expect.poll(() => sent.length).toBe(1);
  await page.reload();
  await expect(toggle(page)).toBeVisible();
  expect(sent).toHaveLength(1);
});
