import type { Account, Transaction } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot, demoSyncs } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const acct = (
  id: string,
  name: string,
  institution: string,
  type: Account["type"],
  cents: number,
) =>
  ({
    id,
    source: id.startsWith("monarch:") ? "monarch" : "plaid",
    externalId: id,
    name,
    institution,
    type,
    subtype: "",
    balanceCents: cents,
    updatedAt: "2026-12-10T08:00:00Z",
  }) satisfies Account;

const tx = (id: string, accountId: string, date: string, merchant: string, raw: string) =>
  ({
    id,
    accountId,
    date,
    amountCents: -2_500,
    merchant,
    rawDescription: raw,
    categoryId: "restaurants",
    notes: "",
    pending: false,
    reviewed: false,
    categoryConfidence: "low",
  }) satisfies Transaction;

const snapshot = () => {
  const base = demoSnapshot();
  return {
    ...base,
    accounts: [
      ...base.accounts,
      acct("plaid:venmo", "Personal Profile", "Venmo - Personal", "cash", 5_000),
      acct("monarch:chk", "CHECKING PLUS (...1234)", "Example Credit Union", "cash", 90_000),
      acct(
        "monarch:ira",
        "ALEX SAMPLE ROTH IRA (...5678)",
        "Example Brokerage",
        "investment",
        30_000,
      ),
      acct("monarch:brk", "Brokerage Account (...a1b2)", "Example Brokerage", "investment", 20_000),
      {
        ...acct("monarch:venmo", "Personal Profile", "Venmo - Personal", "cash", 7_000),
        closedOn: "2026-12-10",
      },
      acct(
        "monarch:old",
        "Old Brokerage (from Monarch)",
        "Example Brokerage",
        "investment",
        10_000,
      ),
    ],
    transactions: [
      tx("t-venmo-live", "plaid:venmo", "2026-12-10", "Jordan Lee", "Dinner split"),
      tx("t-venmo-bare", "plaid:venmo", "2026-12-09", "Sam Park", "Sam Park"),
      tx("t-monarch-new", "monarch:chk", "2026-12-08", "Corner Cafe", "CORNER CAFE"),
      tx("t-raw-person", "monarch:chk", "2026-12-07", "JORDAN EXAMPLE", "JORDAN EXAMPLE"),
      tx(
        "t-raw-masked",
        "monarch:chk",
        "2026-12-06",
        "Withdrawal to Example Savings XXXXXXX1234",
        "Withdrawal to Example Savings XXXXXXX1234",
      ),
      tx("t-monarch-old", "monarch:chk", "2026-11-20", "Corner Cafe", "CORNER CAFE"),
      ...base.transactions,
    ],
  };
};

const open = (page: Page, route: string) =>
  openLive(page, route, {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snapshot()) }),
    "GET /api/transactions": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snapshot().transactions) }),
    "GET /api/sync-status": (r) => {
      const { monarch: _, ...rest } = demoSyncs();
      return r.fulfill({ contentType: "application/json", body: JSON.stringify(rest) });
    },
    "GET /api/plaid/logos": (r) =>
      r.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ "Example Bank": `data:image/png;base64,${PIXEL}` }),
      }),
    "GET /api/net-worth": respond(200, []),
  });

const names = (page: Page) => page.locator("tbody th[scope=row] .account-name > a");

test.describe("messy real shapes", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("account names are clean", async ({ page }) => {
    await open(page, "/wealth");
    await page.locator("main h1").waitFor();
    const all = await names(page).allInnerTexts();
    expect(all).toEqual(
      expect.arrayContaining([
        "Checking Plus 1234",
        "Roth IRA 5678",
        "Brokerage Account a1b2",
        "Old Brokerage",
        "Venmo",
      ]),
    );
    expect(all.join("|")).not.toMatch(/\(\.\.\.|from Monarch|ALEX|CHECKING PLUS/);
  });

  test("a Monarch account replaced by a bank link leaves the list and the total", async ({
    page,
  }) => {
    await open(page, "/wealth");
    await page.locator("main h1").waitFor();
    const venmo = page.getByRole("rowheader", { name: "Venmo" });
    await expect(venmo).toHaveCount(1);
    await expect(page.locator("tr", { has: venmo })).toContainText("$50");
    await expect(page.locator("main")).not.toContainText("$70");
  });

  test("Plaid institution logos replace letters and the fallback stays", async ({ page }) => {
    await open(page, "/wealth");
    const bank = page.locator("tr", {
      has: page.getByRole("rowheader", { name: /Checking 1001/ }),
    });
    await expect(bank.locator("img.logo")).toHaveCount(1);
    const credit = page.locator("tr", { has: page.getByRole("rowheader", { name: /Venmo/ }) });
    await expect(credit.locator(".logo-initials")).toHaveCount(0);
    await expect(credit.locator("svg").first()).toBeVisible();
    const unlisted = page.locator("tr", {
      has: page.getByRole("rowheader", { name: /Checking Plus/ }),
    });
    await expect(unlisted.locator(".logo-initials")).toHaveText("EC");
  });

  test("every table shares one grid and balances end on the same edge", async ({ page }) => {
    await open(page, "/wealth");
    await page.locator("table.accounts-grid").first().waitFor();
    const edges = await page.locator("table.accounts-grid").evaluateAll((tables) =>
      tables.map((t) => {
        const head = [...t.querySelectorAll("thead th")].map((h) =>
          Math.round(h.getBoundingClientRect().left),
        );
        const bal = t.querySelector("tbody td.balance")?.getBoundingClientRect();
        return {
          head,
          right: Math.round(bal?.right ?? 0),
          left: Math.round(t.getBoundingClientRect().left),
        };
      }),
    );
    expect(edges.length).toBeGreaterThan(2);
    for (const e of edges) {
      expect(e.head).toEqual(edges[0]?.head);
      expect(e.right).toBe(edges[0]?.right);
    }
  });

  test("credit card balances are ink with no minus sign", async ({ page }) => {
    await open(page, "/wealth");
    const cell = page
      .locator("tr", { has: page.getByRole("rowheader", { name: /Card 1 2001/ }) })
      .locator("td.balance");
    await expect(cell).not.toHaveText(/^[-\u2212]/);
    const [card, cash] = await Promise.all([
      cell.evaluate((el) => getComputedStyle(el).color),
      page
        .locator("td.balance")
        .first()
        .evaluate((el) => getComputedStyle(el).color),
    ]);
    expect(card).toBe(cash);
  });

  test("Connections shows the Monarch import date", async ({ page }) => {
    await open(page, "/settings/connections");
    const monarch = page.locator(".conn-row", { has: page.getByText("Monarch", { exact: true }) });
    await expect(monarch).toContainText("Dec 8, 2026");
    await expect(monarch).not.toContainText("never");
  });

  test("a live Venmo row reads person, memo and Venmo in Transactions, Review and the day list", async ({
    page,
  }) => {
    await open(page, "/spending/transactions");
    const row = page.locator('[data-tx-id="t-venmo-live"]');
    await expect(row.locator(".merchant-name")).toHaveText("Jordan Lee");
    await expect(row.locator(".merchant-memo")).toContainText("Dinner split");
    await expect(row).not.toContainText("Venmo");
    await expect(row.locator(".venmo-mark")).toHaveCount(1);
    await expect(row.locator(".venmo-via")).toHaveCount(0);
    const bare = page.locator('[data-tx-id="t-venmo-bare"]');
    await expect(bare.locator(".merchant-memo")).toHaveCount(0);

    await open(page, "/spending");
    await page.locator('.cal-day[data-date="2026-12-10"]').click();
    const day = page.locator("li", { has: page.locator(".venmo-mark") }).first();
    await expect(day.locator(".merchant-name")).toHaveText("Jordan Lee");
    await expect(day.locator(".merchant-memo").first()).toContainText("Dinner split");

    await open(page, "/review");
    await page.locator(".rv-card").waitFor();
    for (let n = 0; n < 12; n++) {
      if ((await page.locator(".rv-card h2").textContent()) === "Jordan Lee") break;
      await page.keyboard.press("ArrowRight");
    }
    const card = page.locator(".rv-card");
    await expect(card.locator("h2")).toHaveText("Jordan Lee");
    await expect(card.locator(".merchant-memo")).toContainText("Dinner split");
    await expect(card.locator(".venmo-source")).toHaveCount(0);
    await expect(card.locator(".venmo-via")).toHaveCount(0);
  });

  test("raw bank names read clean in Transactions and Review", async ({ page }) => {
    await open(page, "/spending/transactions");
    const person = page.locator('[data-tx-id="t-raw-person"]');
    const masked = page.locator('[data-tx-id="t-raw-masked"]');
    await expect(person.locator(".merchant-name")).toHaveText("Jordan Example");
    await expect(masked.locator(".merchant-name")).toHaveText("Withdrawal to Example Savings");

    await open(page, "/review");
    await page.locator(".rv-card").waitFor();
    const seen = new Set<string>();
    for (let n = 0; n < 40; n++) {
      seen.add((await page.locator(".rv-card h2").textContent()) ?? "");
      await page.keyboard.press("ArrowRight");
    }
    expect(seen).toContain("Jordan Example");
    expect(seen).toContain("Withdrawal to Example Savings");
  });
});
