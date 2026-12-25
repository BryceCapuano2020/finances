import { expect, type Page, type Route, test } from "@playwright/test";
import { demoLinkPreview } from "../src/fixturePlaid.ts";
import { demoPlaidItems } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";
import { finishLink, linkConfig, stubPlaidLink } from "./plaidLink.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const CONNECTIONS = "/settings/connections";
const bankRow = (page: Page, name: string) =>
  page.locator(".brow", { has: page.getByText(name, { exact: true }) });

const items = (r: Route) => r.fulfill({ json: { items: demoPlaidItems() } });

const atLiveBank = async (page: Page, posts: Record<string, (r: Route) => Promise<void>>) => {
  await openLive(page, CONNECTIONS, {
    "GET /api/plaid/items": items,
    "GET /api/plaid/items/item1/link": respond(200, {
      status: "live",
      done: 0,
      total: 0,
      error: null,
    }),
    "GET /api/plaid/items/item1/preview": respond(200, demoLinkPreview("item1")),
    ...posts,
  });
  await bankRow(page, "Example Bank").getByRole("button", { name: "Review" }).click();
  await expect(page.locator(".px-acct")).toHaveCount(1);
};

export const defineBankPickerTests = () => {
  for (const size of SIZES)
    test(`Add account opens the bank's picker and reports it at ${size.width}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await stubPlaidLink(page);
      const calls: unknown[] = [];
      const spy = (reply: unknown) => (r: Route) => {
        calls.push(r.request().postDataJSON());
        return r.fulfill({ json: reply });
      };
      await openLive(page, CONNECTIONS, {
        "GET /api/plaid/items": items,
        "POST /api/plaid/link-token": spy({ linkToken: "link-update" }),
        "POST /api/plaid/items/item3/repaired": spy({ ok: true }),
      });
      const add = bankRow(page, "Example Brokerage")
        .getByRole("button", { name: "Add account" })
        .first();
      await add.scrollIntoViewIfNeeded();
      await expect(add).toBeInViewport({ ratio: 1 });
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

  test("a paused bank offers Add account beside its accounts", async ({ page }) => {
    const paused = demoPlaidItems().map((i) =>
      i.itemId === "item3" ? { ...i, status: "paused", newAccounts: false } : i,
    );
    await openLive(page, CONNECTIONS, {
      "GET /api/plaid/items": (r) => r.fulfill({ json: { items: paused } }),
    });
    await bankRow(page, "Example Brokerage")
      .getByRole("button", { name: /Accounts/ })
      .click();
    await expect(page.getByRole("button", { name: "Add account" })).toBeVisible();
  });

  test("Confirm at a live bank sends the waiting account", async ({ page }) => {
    const sent: unknown[] = [];
    await atLiveBank(page, {
      "POST /api/plaid/items/item1/confirm": (r) => {
        sent.push(r.request().postDataJSON());
        return r.fulfill({ status: 202, json: { status: "live", error: null } });
      },
    });
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByRole("heading", { name: "Example Bank linked" })).toBeVisible();
    expect(sent).toMatchObject([{ matches: { "plaid-cash": "demo-held" } }]);
  });

  test("a match that rolled back says why and does not claim success", async ({ page }) => {
    await atLiveBank(page, {
      "POST /api/plaid/items/item1/confirm": (r) =>
        r.fulfill({ status: 202, json: { status: "live", error: "The bank row moved" } }),
    });
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByRole("button", { name: "Confirm" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Example Bank linked" })).toHaveCount(0);
  });

  test("Discard at a live bank keeps the bank", async ({ page }) => {
    await atLiveBank(page, {
      "POST /api/plaid/items/item1/discard": (r) => r.fulfill({ json: { ok: true } }),
    });
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByRole("button", { name: "Confirm discard" }).click();
    await expect(page.getByRole("heading", { name: "Not added" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Connections" }).click();
    await expect(bankRow(page, "Example Bank")).toBeVisible();
  });
};
