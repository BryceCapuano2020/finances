import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

test.setTimeout(90_000);

const PAGE = 500;

const rowsFrom = (start: number, count: number) => {
  const template = demoSnapshot().transactions[0];
  if (!template) throw new Error("fixture changed");
  return Array.from({ length: count }, (_, k) => {
    const i = start + k;
    const date = new Date(Date.UTC(2030, 10, 30) - i * 3_600_000 * 6).toISOString().slice(0, 10);
    return { ...template, id: `row-${String(i).padStart(4, "0")}`, date, merchant: `Shop ${i}` };
  });
};

const showAll = async (page: Page) => {
  const button = page.getByRole("button", { name: "Load older transactions" });
  await expect(async () => {
    // Playwright's scrollIntoViewIfNeeded does not move the page in WebKit here.
    await page
      .locator(".tx-block")
      .last()
      .evaluate((el) => el.scrollIntoView({ block: "end" }));
    await expect(button).toBeVisible({ timeout: 500 });
  }).toPass();
  return button;
};

test("a date edit on the last loaded row does not move the next page cursor", async ({ page }) => {
  const first = rowsFrom(0, PAGE);
  const last = first.at(-1);
  if (!last) throw new Error("no rows");
  const cursors: string[] = [];
  await openLive(page, `/spending/transactions?tx=${last.id}`, {
    "GET /api/transactions": (r) => {
      const before = new URL(r.request().url()).searchParams.get("before");
      if (!before) return r.fulfill({ json: first });
      cursors.push(before);
      return r.fulfill({ json: rowsFrom(PAGE, 20) });
    },
    [`PATCH /api/transactions/${last.id}`]: respond(200, {}),
  });
  const drawer = page.locator(".drawer");
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: /^Date / }).click();
  await drawer.locator('input[type="date"]').fill("2030-12-10");
  await drawer.locator('input[type="date"]').press("Enter");
  await expect(page.locator(`[data-tx-id="${last.id}"]`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await (await showAll(page)).click();
  await expect.poll(() => cursors).toEqual([`${last.date}|${last.id}`]);
  await expect(page.locator('[data-tx-id="row-0519"]')).toHaveCount(1);
  await expect(page.locator(`[data-tx-id="${last.id}"]`)).toHaveCount(1);
});

test("an edit made while an older page loads survives the page", async ({ page }) => {
  const first = rowsFrom(0, PAGE);
  const edited = first.at(-2);
  if (!edited) throw new Error("no rows");
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await openLive(page, "/spending/transactions", {
    "GET /api/transactions": async (r) => {
      const before = new URL(r.request().url()).searchParams.get("before");
      if (!before) return r.fulfill({ json: first });
      await held;
      return r.fulfill({ json: rowsFrom(PAGE, 20) });
    },
    [`PATCH /api/transactions/${edited.id}`]: respond(200, {}),
  });
  await (await showAll(page)).click();
  await expect(page.getByRole("button", { name: "Loading" })).toBeVisible();
  const row = page.locator(`[data-tx-id="${edited.id}"]`);
  await row.scrollIntoViewIfNeeded();
  await row.locator("[data-tx-open]").click();
  const drawer = page.locator(".drawer");
  await drawer.getByRole("button", { name: /^Date / }).click();
  await drawer.locator('input[type="date"]').fill("2030-12-10");
  await drawer.locator('input[type="date"]').press("Enter");
  const moved = page.locator(`section[aria-label="2030-12-10"] [data-tx-id="${edited.id}"]`);
  await expect(moved).toHaveCount(1);
  release();
  await expect(page.locator('[data-tx-id="row-0519"]')).toHaveCount(1);
  await expect(moved).toHaveCount(1);
  await expect(row).toHaveCount(1);
});

test("Load older stays hidden until the first page is in, then pages with a cursor", async ({
  page,
}) => {
  const first = rowsFrom(0, PAGE);
  const last = first.at(-1);
  if (!last) throw new Error("no rows");
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const cursors: string[] = [];
  const older = page.getByRole("button", { name: "Load older transactions" });
  await openLive(page, "/spending/transactions", {
    "GET /api/transactions": async (r) => {
      const before = new URL(r.request().url()).searchParams.get("before");
      if (!before) {
        await held;
        return r.fulfill({ json: first });
      }
      cursors.push(before);
      return r.fulfill({ json: rowsFrom(PAGE, 20) });
    },
  });
  await expect(older).toHaveCount(0);
  release();
  await (await showAll(page)).click();
  await expect.poll(() => cursors).toEqual([`${last.date}|${last.id}`]);
});
