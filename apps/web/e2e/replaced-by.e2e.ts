import { expect, type Page, test } from "@playwright/test";
import { demoPlaidItems } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const item = { ...demoPlaidItems()[0], itemId: "item9", institutionName: "Harbor Invest" };

const account = (plaidAccount: string, name: string, cents: number | null) => ({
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

const whole = {
  id: "monarch:lump",
  name: "Old investments",
  cents: 6_000_000,
  since: "2024-03-01",
  counted: [],
};

const preview = {
  itemId: "item9",
  status: "preview",
  netWorthCents: 6_000_000,
  earlierCents: {},
  accounts: [
    account("p-roth", "Roth IRA", 2_000_000),
    account("p-brokerage", "Brokerage", 1_000_000),
    account("p-401k", "401(k)", null),
  ],
  wholes: [whole],
};

const later = {
  ...preview,
  accounts: [account("p-work", "Work 401(k)", 3_000_000)],
  wholes: [
    {
      ...whole,
      cents: 3_000_000,
      counted: [
        { name: "Roth IRA", cents: 2_000_000, on: "2026-11-19" },
        { name: "Brokerage", cents: 1_000_000, on: "2026-11-19" },
      ],
    },
  ],
};

const open = async (page: Page, loaded: object, sent: unknown[]) => {
  await openLive(page, "/settings/connections/review?item=item9", {
    "GET /api/plaid/items": respond(200, { items: [item] }),
    "GET /api/plaid/items/item9/preview": respond(200, loaded),
    "GET /api/plaid/items/item9/link": respond(200, { status: "preview", done: 0, total: 0 }),
    "POST /api/plaid/items/item9/confirm": (route) => {
      sent.push(route.request().postDataJSON());
      return route.fulfill({ json: { status: "linking", done: 0, total: 1, error: null } });
    },
  });
  return {
    card: page.getByRole("region", { name: "Old investments replaced by" }),
    worth: page.getByRole("region", { name: "Net worth" }),
  };
};

for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  const shot = async (page: Page, name: string) => {
    await page.setViewportSize({ width: size.width, height: size.width < 768 ? 1600 : 1300 });
    await page.screenshot({
      path: `test-results/replaced-${name}-${size.width}.png`,
      animations: "disabled",
    });
  };

  test(`splits an imported account at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    const sent: unknown[] = [];
    const { card, worth } = await open(page, preview, sent);
    await expect(card.getByRole("checkbox", { name: /401/ })).toBeDisabled();
    await expect(worth).toContainText("$90,000");
    const waiting = page.getByRole("region", { name: "401(k)", exact: true });
    await expect(waiting).toContainText("Waiting for the bank");
    await expect(waiting.getByRole("radio")).toHaveCount(0);
    const confirm = page.getByRole("button", { name: "Confirm" });
    await expect(confirm).toBeDisabled();
    await expect(page.getByText("Ready", { exact: true })).toHaveCount(0);
    await shot(page, "1-first");
    await card.getByRole("checkbox", { name: "None of these" }).click();
    await expect(confirm).toBeEnabled();
    await card.getByRole("checkbox", { name: /Roth/ }).click();
    await card.getByRole("checkbox", { name: /Brokerage/ }).click();
    await expect(card).toContainText("$30,000");
    await expect(worth).not.toContainText("$90,000");
    await expect(card.getByRole("radio", { name: "More to come" })).toBeChecked();
    await shot(page, "2-ticked");
    await card.getByRole("radio", { name: "That was all" }).click();
    await expect(card).toContainText("Removed on");
    await expect(worth).toContainText("$30,000");
    await shot(page, "3-all");
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect
      .poll(() => sent[0])
      .toMatchObject({
        parts: { "p-roth": "monarch:lump", "p-brokerage": "monarch:lump" },
        finished: ["monarch:lump"],
      });
  });

  test(`shows what is counted at a later bank at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    const { card } = await open(page, later, []);
    await expect(card.getByRole("checkbox", { name: /Roth/ })).toHaveCount(0);
    await expect(card).toContainText("$60,000");
    await expect(card).toContainText("$30,000");
    await expect(page.getByRole("button", { name: "Confirm" })).toBeDisabled();
    await shot(page, "4-later");
    await card.getByRole("checkbox", { name: /Work/ }).click();
    await expect(card.getByRole("radio")).toHaveCount(0);
  });
}
