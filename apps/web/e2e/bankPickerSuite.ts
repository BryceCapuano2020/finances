import { expect, type Route, test } from "@playwright/test";
import { demoPlaidItems } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";
import { finishLink, linkConfig, stubPlaidLink } from "./plaidLink.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

export const defineBankPickerTests = () => {
  for (const size of SIZES)
    test(`Add account opens the bank's picker and reports it at ${size.width}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(size);
      await stubPlaidLink(page);
      const calls: unknown[] = [];
      const spy = (reply: unknown) => (r: Route) => {
        calls.push(r.request().postDataJSON());
        return r.fulfill({ json: reply });
      };
      await openLive(page, "/settings/connections", {
        "GET /api/plaid/items": (r) => r.fulfill({ json: { items: demoPlaidItems() } }),
        "POST /api/plaid/link-token": spy({ linkToken: "link-update" }),
        "POST /api/plaid/items/item3/repaired": spy({ ok: true }),
      });
      const bank = page.locator(".brow", {
        has: page.getByText("Example Brokerage", { exact: true }),
      });
      const add = bank.getByRole("button", { name: "Add account" }).first();
      await add.scrollIntoViewIfNeeded();
      await expect(add).toBeInViewport({ ratio: 1 });
      await page.screenshot({
        path: info.outputPath(`add-accounts-${size.width}.png`),
        scale: "device",
        animations: "disabled",
      });
      await add.focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => linkConfig(page)).toMatchObject({ token: "link-update" });
      await finishLink(page, "public-update", {
        name: "Example Brokerage",
        institution_id: "ins_3",
      });
      await expect
        .poll(() => calls)
        .toEqual([{ itemId: "item3", addAccounts: true }, { addedAccounts: true }]);
      await expect(page.getByText("Accounts updated")).toBeVisible();
    });
};
