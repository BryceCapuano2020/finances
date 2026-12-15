import type { Account } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoPlaidItems, demoSnapshot, demoSyncs } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const account = (id: string, institution: string, source: Account["source"]): Account => ({
  id,
  source,
  externalId: id,
  name: `${institution} Checking`,
  institution,
  type: "cash",
  subtype: "",
  balanceCents: 500_000,
  updatedAt: "2030-12-09T22:00:00Z",
});

const item = (institutionName: string, lastSyncedAt: string) => ({
  ...demoPlaidItems()[0],
  itemId: institutionName,
  institutionName,
  lastSyncedAt,
});

const history = (accountId: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    accountId,
    date: `2030-12-0${i + 1}`,
    balanceCents: 400_000 + i * 10_000,
  }));

const open = (page: Page, route: string, accounts: Account[], rows = history("none", 0)) =>
  openLive(page, route, {
    "GET /api/snapshot": respond(200, { ...demoSnapshot(), accounts }),
    "GET /api/net-worth": respond(200, []),
    "GET /api/account-history": respond(200, rows),
    "GET /api/sync-status": respond(200, {
      plaid: {
        ...demoSyncs().plaid,
        finishedAt: "2030-12-10T11:55:00Z",
        ok: true,
      },
    }),
    "GET /api/plaid/items": respond(200, {
      items: [
        item("Example Bank", "2030-12-10T10:00:00Z"),
        item("Venmo", "2030-12-10T09:00:00Z"),
        item("Sample Card", "2030-12-10T09:00:00Z"),
      ],
    }),
    "GET /api/plaid/logos": respond(200, { "Sample Card": `data:image/png;base64,${PIXEL}` }),
  });

test("the pill, Wealth and Connections all read the last successful bank check", async ({
  page,
}) => {
  const bank = account("plaid:bank", "Example Bank", "plaid");
  await open(page, "/wealth", [bank]);
  const pill = page.getByRole("navigation", { name: "Main" }).getByRole("link", {
    name: /Last sync/,
  });
  await expect(pill).toHaveText("2h");
  await expect(
    page.locator("tr", { has: page.getByRole("rowheader", { name: /Example Bank Checking/ }) }),
  ).toContainText("2h");
  await page.goto("/#/settings/connections");
  await expect(page.locator(".brow", { hasText: "Example Bank" })).toContainText("2 hours ago");
});

test("a Venmo bank on Connections wears the Venmo mark", async ({ page }) => {
  await open(page, "/settings/connections", [account("plaid:v", "Venmo", "plaid")]);
  await expect(page.locator(".brow", { hasText: "Venmo" }).locator(".venmo-mark")).toBeVisible();
});

test("an institution name variant still finds its logo, and a long name stays on one line", async ({
  page,
}) => {
  const long = account("plaid:c", "Sample Card Credit Card Rewards Platinum Edition Plus", "plaid");
  await open(page, "/wealth", [long]);
  const row = page.locator("tr", { has: page.getByRole("rowheader", { name: /Sample Card/ }) });
  await expect(row.locator("img.logo")).toHaveCount(1);
  const cell = row.locator("td.institution");
  await expect(cell).toHaveAttribute("title", long.institution);
  await expect(cell).toHaveCSS("white-space", "nowrap");
  await expect(cell).toHaveCSS("text-overflow", "ellipsis");
  expect(await cell.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

test("a sparkline needs three real balance points", async ({ page }) => {
  const few = account("monarch:few", "Import Bank", "monarch");
  const many = account("monarch:many", "Archive Bank", "monarch");
  await open(page, "/wealth", [few, many], [...history(few.id, 2), ...history(many.id, 4)]);
  const spark = (name: RegExp) =>
    page.locator("tr", { has: page.getByRole("rowheader", { name }) }).locator("td.spark svg");
  await expect(spark(/Archive Bank/)).toBeVisible();
  await expect(spark(/Import Bank/)).toHaveCount(0);
});
