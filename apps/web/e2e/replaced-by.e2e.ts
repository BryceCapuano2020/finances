import { expect, test } from "@playwright/test";
import { demoLinkPreview } from "../src/fixturePlaid.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const REVIEW = "/settings/connections/review?item=item5";

const invest = (plaidAccount: string, name: string) => ({
  ...demoLinkPreview("item5").accounts[2],
  plaidAccount,
  name,
  type: "investment",
  match: { kind: "new", plaid: plaidAccount },
  monarchAccount: null,
});

const preview = {
  ...demoLinkPreview("item5"),
  accounts: [invest("p-roth", "Harbor Roth IRA"), invest("p-brokerage", "Harbor Brokerage")],
  wholes: [{ id: "monarch:lump", name: "Old investments" }],
};

for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
])
  test(`says which accounts replace an imported one at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    let sent: unknown;
    await openLive(page, REVIEW, {
      "GET /api/plaid/items/item5/preview": respond(200, preview),
      "GET /api/plaid/items/item5/link": respond(200, { status: "preview", done: 0, total: 0 }),
      "POST /api/plaid/items/item5/confirm": (route) => {
        sent = route.request().postDataJSON();
        return route.fulfill({ json: { status: "linking", done: 0, total: 1, error: null } });
      },
    });
    const panel = page.getByRole("region", { name: "Old investments replaced by" });
    await panel.getByRole("checkbox", { name: "Harbor Roth IRA" }).click();
    await panel.getByRole("checkbox", { name: "Harbor Brokerage" }).click();
    await panel.getByRole("checkbox", { name: "That was all of it" }).click();
    await page.screenshot({ path: `test-results/replaced-by-${size.width}.png`, fullPage: true });
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect
      .poll(() => sent)
      .toMatchObject({
        parts: { "p-roth": "monarch:lump", "p-brokerage": "monarch:lump" },
        finished: ["monarch:lump"],
      });
  });
