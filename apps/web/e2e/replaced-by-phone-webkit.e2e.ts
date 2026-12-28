import { expect, type Page, test } from "@playwright/test";
import { demoPlaidItems } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ browserName: "webkit", timezoneId: "UTC", hasTouch: true });

const account = (plaidAccount: string, name: string, cents: number) => ({
  plaidAccount,
  name,
  type: "investment",
  mask: null,
  match: { kind: "new", plaid: plaidAccount },
  monarchAccount: null,
  adopted: { sure: 0, likely: [] },
  unmatched: { plaid: 0, monarch: 0, plaidRows: [], monarchRows: [] },
  figures: [],
  tieOut: null,
  cents,
});

const preview = {
  itemId: "item9",
  status: "preview",
  netWorthCents: 6_000_000,
  earlierCents: { "monarch:lump": 6_000_000 },
  accounts: [
    account("p-roth", "Roth IRA", 2_000_000),
    account("p-brokerage", "Brokerage", 1_000_000),
    account("p-hsa", "Health savings", 1_500_000),
  ],
  wholes: [
    {
      id: "monarch:lump",
      name: "Old investments",
      cents: 6_000_000,
      since: "2024-03-01",
      asOf: "2026-12-09",
      counted: [],
    },
  ],
};

const choose = async (page: Page, name: string, option: string) => {
  const added = page.getByRole("region", { name, exact: true });
  await added.getByRole("button", { name: /^Replaces/ }).tap();
  await added.getByRole("button", { name: new RegExp(`^${option}`) }).tap();
};

for (const height of [844, 664]) {
  test(`has Confirm and Discard free of the tab bar at 390 by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height });
    await openLive(page, "/settings/connections/review?item=item9", {
      "GET /api/plaid/items": respond(200, {
        items: [{ ...demoPlaidItems()[0], itemId: "item9" }],
      }),
      "GET /api/plaid/items/item9/preview": respond(200, preview),
      "GET /api/plaid/items/item9/link": respond(200, { status: "preview", done: 0, total: 0 }),
    });
    for (const name of [/^Confirm/, "Discard"]) {
      const button = page.getByRole("button", { name });
      await expect(button).toBeInViewport({ ratio: 1 });
      await expect
        .poll(() =>
          button.evaluate((el) => {
            const box = el.getBoundingClientRect();
            return [box.top + 2, box.bottom - 2].every((y) =>
              el.contains(document.elementFromPoint(box.x + box.width / 2, y)),
            );
          }),
        )
        .toBe(true);
    }
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.screenshot({ path: `test-results/replaced-phone-${height}.png` });
    await choose(page, "Roth IRA", "Old investments");
    await choose(page, "Brokerage", "Old investments");
    await choose(page, "Health savings", "Nothing, new account");
    await expect(page.getByRole("region", { name: "Net worth" })).toContainText("$75,000");
    const heights = await Promise.all(
      [/^Confirm/, "Discard"].map(async (name) => {
        const box = await page.getByRole("button", { name }).boundingBox();
        return box?.height;
      }),
    );
    expect(heights[0]).toBe(heights[1]);
    await page.screenshot({ path: `test-results/replaced-unticked-${height}.png` });
  });
}

test("says balances changed in the bar, above the buttons, until the next change", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await openLive(page, "/settings/connections/review?item=item9", {
    "GET /api/plaid/items": respond(200, { items: [{ ...demoPlaidItems()[0], itemId: "item9" }] }),
    "GET /api/plaid/items/item9/preview": respond(200, preview),
    "GET /api/plaid/items/item9/link": respond(200, { status: "preview", done: 0, total: 0 }),
    "POST /api/plaid/items/item9/confirm": respond(409, {
      error: "Balances changed. Check the new figures, then Confirm",
      stale: true,
    }),
  });
  await choose(page, "Roth IRA", "Old investments");
  await choose(page, "Brokerage", "Nothing, new account");
  await choose(page, "Health savings", "Nothing, new account");
  await page.getByRole("button", { name: /^Confirm/ }).click();
  const alert = page.getByRole("alert").filter({ hasText: "Balances changed" });
  await expect(alert).toBeInViewport({ ratio: 1 });
  const bar = page.locator(".px-bar");
  await expect(bar.getByRole("alert")).toHaveText(/Balances changed/);
  await expect
    .poll(async () => {
      const said = await alert.boundingBox();
      const button = await page.getByRole("button", { name: "Discard" }).boundingBox();
      const gap = said && button ? button.y - (said.y + said.height) : -1;
      return gap >= 0 && gap <= 16;
    })
    .toBe(true);
  await page.screenshot({ path: "test-results/replaced-stale-664.png" });
  await choose(page, "Brokerage", "Old investments");
  await expect(page.getByText("Balances changed")).toHaveCount(0);
});
