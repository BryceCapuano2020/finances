import { expect, type Page, test } from "@playwright/test";
import { demoLinkPreview } from "../src/fixturePlaid.ts";
import { demoPlaidItems } from "../src/fixtures.ts";
import { goTo, openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
];

const REVIEW = "/settings/connections/review?item=item5";

const account = (page: Page, name: string) =>
  page.locator(".px-acct", { has: page.getByText(name, { exact: true }) });

const confirm = (page: Page) => page.getByRole("button", { name: "Confirm" });

test.describe("link review", () => {
  test("shows the bank, each account, its figures and the tie out", async ({ page }) => {
    await openDemo(page, REVIEW);
    await expect(page.locator("main h1")).toHaveText("Harbor Card");
    await expect(page.getByText(/accounts? found/)).toHaveCount(0);
    await expect(page.locator(".px-acct")).toHaveCount(3);
    const cash = account(page, "Harbor Cash Card");
    for (const label of ["Matched", "Likely", "Only in Ingot", "Only at bank", "Added", "Balance"])
      await expect(cash.locator(".px-fig").getByText(label, { exact: true })).toBeVisible();
    await expect(cash.locator(".px-fig", { hasText: "Matched" })).toContainText("412");
    await expect(cash).toContainText("Agrees");
    await expect(account(page, "Harbor Rewards Visa")).toContainText("Off by $23");
    const savings = account(page, "Harbor Savings");
    await expect(savings.locator(".px-fig").getByText("Balance", { exact: true })).toHaveCount(0);
    await expect(savings).not.toContainText("Agrees");
    await expect(page.locator("main")).not.toContainText(/cost/i);
  });

  test("Confirm waits until every account has a match", async ({ page }) => {
    await openDemo(page, REVIEW);
    await expect(confirm(page)).toBeDisabled();
    await expect(page.getByText("1 to pick")).toBeVisible();
    const cash = account(page, "Harbor Cash Card");
    await expect(cash.getByRole("radio", { name: "Harbor Cash Card" })).toBeChecked();
    const rewards = account(page, "Harbor Rewards Visa");
    await expect(rewards.getByText("Pick one")).toBeVisible();
    await rewards.getByRole("radio", { name: "Harbor Travel Card" }).click();
    await expect(confirm(page)).toBeEnabled();
    await expect(page.getByText("New", { exact: true })).toBeVisible();
  });

  test("Rows opens the likely and unmatched tables and accepts likely per row", async ({
    page,
  }) => {
    await openDemo(page, REVIEW);
    const cash = account(page, "Harbor Cash Card");
    await cash.getByText("Rows").click();
    await expect(cash.getByRole("heading", { name: "Likely" })).toBeVisible();
    await expect(cash.getByRole("heading", { name: "Only in Ingot" })).toBeVisible();
    await expect(cash.getByRole("heading", { name: "Only at bank" })).toBeVisible();
    await expect(cash.getByRole("row", { name: /Lantern Cafe/ }).first()).toContainText("$21");
    const accept = cash.getByRole("checkbox", { name: /Lantern Cafe/ });
    await expect(accept).toBeChecked();
    await accept.uncheck();
    await expect(accept).not.toBeChecked();
  });

  test("review rows show both names, signs, newest first and the year when it is older", async ({
    page,
  }) => {
    await openDemo(page, REVIEW);
    const cash = account(page, "Harbor Cash Card");
    await cash.getByText("Rows").click();
    const likely = cash.getByRole("row", { name: /LANTERN CAFE #0412/ });
    await expect(likely).toContainText("Lantern Cafe");
    await expect(likely).toContainText("$21");
    await expect(likely).toContainText("$18");
    await expect(likely).not.toContainText("-");
    const ledgerTable = cash.locator(".px-sect", { hasText: "Only in Ingot" });
    const deposit = ledgerTable.getByRole("row", { name: /Cash deposit/ });
    await expect(deposit).toContainText("+$80");
    await expect(deposit.locator(".pos")).toHaveText("+$80");
    const transfer = ledgerTable.getByRole("row", { name: /Transfer to savings/ });
    await expect(transfer).toContainText("$200");
    await expect(transfer).not.toContainText(/[+-]/);
    const likelyRows = cash.locator(".px-sect", { hasText: "Likely" }).locator("tbody tr");
    await expect(likelyRows.first()).toContainText("Lantern Cafe");
    await expect(likelyRows.last()).toContainText("Harbor Gas");
    const bankRows = cash.locator(".px-sect", { hasText: "Only at bank" }).locator("tbody tr");
    await expect(bankRows).toHaveText([
      /Dec 9.*Bike Works/,
      /Dec 8.*Corner Deli/,
      /Dec 30, 2025.*Gift Shop/,
    ]);
  });

  test("Discard leaves with nothing saved", async ({ page }) => {
    await openDemo(page, REVIEW);
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByRole("button", { name: "Confirm discard" }).click();
    await expect(page.getByRole("heading", { name: "Link discarded" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Connections" }).click();
    await expect(page).toHaveURL(/#\/settings\/connections$/);
    await expect(page.locator(".brow", { hasText: "Harbor Card" })).toHaveCount(0);
  });

  test("Confirm in demo links the bank and returns to Connections as Synced", async ({ page }) => {
    await openDemo(page, REVIEW);
    await account(page, "Harbor Rewards Visa").getByRole("radio", { name: "New account" }).click();
    await confirm(page).click();
    await expect(page.getByRole("heading", { name: "Harbor Card linked" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Connections" }).click();
    await expect(
      page.locator(".brow", { hasText: "Harbor Card" }).getByRole("img", { name: "Synced" }),
    ).toBeVisible();
  });
});

test.describe("live", () => {
  test("loads the preview and posts the picks and accepted likely rows", async ({ page }) => {
    const posted: unknown[] = [];
    await openLive(page, REVIEW, {
      "GET /api/plaid/items/item5/preview": (r) => r.fulfill({ json: demoLinkPreview("item5") }),
      "POST /api/plaid/items/item5/confirm": (r) => {
        posted.push(r.request().postDataJSON());
        return r.fulfill({ json: { ok: true } });
      },
    });
    await expect(page.locator(".px-acct")).toHaveCount(3);
    await account(page, "Harbor Cash Card").getByText("Rows").click();
    await account(page, "Harbor Cash Card")
      .getByRole("checkbox", { name: /Harbor Gas/ })
      .uncheck();
    await account(page, "Harbor Rewards Visa")
      .getByRole("radio", { name: "Harbor Rewards Card" })
      .click();
    await confirm(page).click();
    await expect(page.getByRole("heading", { name: "Harbor Card linked" })).toBeVisible();
    expect(posted).toEqual([
      {
        matches: {
          "plaid-cash": "demo-cash",
          "plaid-rewards": "demo-rewards",
          "plaid-savings": null,
        },
        likelyAccepted: ["pl1"],
      },
    ]);
  });

  test("a refused confirm shows the reason and keeps the review", async ({ page }) => {
    await openLive(page, REVIEW, {
      "GET /api/plaid/items/item5/preview": (r) => r.fulfill({ json: demoLinkPreview("item5") }),
      "POST /api/plaid/items/item5/confirm": respond(409, { error: "A sync is running" }),
    });
    await account(page, "Harbor Rewards Visa").getByRole("radio", { name: "New account" }).click();
    await confirm(page).click();
    await expect(page.getByText("A sync is running")).toBeVisible();
    await expect(page.locator(".px-acct")).toHaveCount(3);
  });

  for (const [when, after, shows] of [
    ["finished", { status: "live", done: 0, total: 0, error: null }, "Nothing to review"],
    ["running", { status: "linking", done: 1, total: 4, error: null }, "Linking Harbor Card"],
  ] as const)
    test(`a review left open reads the current state once another pick ${when}`, async ({
      page,
    }) => {
      let pressed = false;
      await openLive(page, REVIEW, {
        "GET /api/plaid/items/item5/preview": (r) =>
          r.fulfill({
            json: pressed
              ? { ...demoLinkPreview("item5"), accounts: [] }
              : demoLinkPreview("item5"),
          }),
        "GET /api/plaid/items/item5/link": (r) => r.fulfill({ json: pressed ? after : {} }),
        "POST /api/plaid/items/item5/confirm": (r) => {
          pressed = true;
          return respond(409, { error: "Already matched to Harbor Travel Card", stale: true })(r);
        },
      });
      await account(page, "Harbor Rewards Visa")
        .getByRole("radio", { name: "New account" })
        .click();
      await confirm(page).click();
      await expect(page.getByText(shows)).toBeVisible();
      await expect(page.getByRole("alert")).toHaveText("Already matched to Harbor Travel Card");
      await expect(page.locator(".px-acct")).toHaveCount(0);
    });

  test("Confirm shows progress, survives a reload and lands linked", async ({ page }) => {
    let state: Record<string, unknown> = {};
    const linking = { status: "linking", done: 1, total: 4, error: null };
    let confirms = 0;
    await openLive(page, REVIEW, {
      "GET /api/plaid/items/item5/preview": (r) => r.fulfill({ json: demoLinkPreview("item5") }),
      "GET /api/plaid/items/item5/link": (r) => r.fulfill({ json: state }),
      "POST /api/plaid/items/item5/confirm": (r) => {
        confirms += 1;
        state = linking;
        return r.fulfill({ status: 202, json: linking });
      },
    });
    await account(page, "Harbor Rewards Visa").getByRole("radio", { name: "New account" }).click();
    await confirm(page).click();
    await expect(page.getByRole("heading", { name: "Linking Harbor Card" })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Moving history" })).toHaveAttribute(
      "aria-valuenow",
      "1",
    );
    await page.reload();
    await expect(page.getByRole("heading", { name: "Linking Harbor Card" })).toBeVisible();
    await expect(confirm(page)).toHaveCount(0);
    state = { ...linking, done: 3 };
    await page.clock.runFor(2_000);
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
    state = { status: "live", done: 0, total: 0, error: null };
    await page.clock.runFor(2_000);
    await expect(page.getByRole("heading", { name: "Harbor Card linked" })).toBeVisible();
    expect(confirms).toBe(1);
  });

  test("a confirm that times out reads the real status instead of failing", async ({ page }) => {
    let state: Record<string, unknown> = {};
    await openLive(page, REVIEW, {
      "GET /api/plaid/items/item5/preview": (r) => r.fulfill({ json: demoLinkPreview("item5") }),
      "POST /api/plaid/items/item5/confirm": (r) => {
        state = { status: "linking", done: 2, total: 4, error: null };
        return r.fulfill({ status: 408, json: { error: "timeout" } });
      },
      "GET /api/plaid/items/item5/link": (r) => r.fulfill({ json: state }),
    });
    await account(page, "Harbor Rewards Visa").getByRole("radio", { name: "New account" }).click();
    await confirm(page).click();
    await expect(page.getByRole("heading", { name: "Linking Harbor Card" })).toBeVisible();
    await expect(page.getByText("timeout")).toHaveCount(0);
    await page.clock.runFor(2_000);
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
  });

  test("a stopped link says why and Finish linking resumes it", async ({ page }) => {
    let state: Record<string, unknown> = {
      status: "linking",
      done: 2,
      total: 4,
      error: "D1 is busy",
    };
    await openLive(page, REVIEW, {
      "GET /api/plaid/items/item5/link": (r) => r.fulfill({ json: state }),
      "POST /api/plaid/items/item5/confirm": (r) => {
        state = { status: "live", done: 0, total: 0, error: null };
        return r.fulfill({
          status: 202,
          json: { status: "linking", done: 2, total: 4, error: null },
        });
      },
    });
    await expect(page.getByRole("heading", { name: "Linking stopped" })).toBeVisible();
    await expect(page.getByText("D1 is busy")).toBeVisible();
    await page.getByRole("button", { name: "Finish linking" }).click();
    await expect(page.getByRole("heading", { name: "Linking Harbor Card" })).toBeVisible();
    await page.clock.runFor(2_000);
    await expect(page.getByRole("heading", { name: "Harbor Card linked" })).toBeVisible();
  });

  test("Connections offers Finish linking for a link that stopped", async ({ page }) => {
    const items = demoPlaidItems().map((i) =>
      i.itemId === "item5" ? { ...i, status: "linking" } : i,
    );
    await openLive(page, "/settings/connections", {
      "GET /api/plaid/items": (r) => r.fulfill({ json: { items } }),
      "GET /api/plaid/items/item5/link": (r) =>
        r.fulfill({ json: { status: "linking", done: 1, total: 4, error: null } }),
    });
    const row = page.locator(".brow", { hasText: "Harbor Card" });
    await expect(row.getByRole("img", { name: "Linking" })).toBeVisible();
    await row.getByRole("button", { name: "Finish linking" }).click();
    await expect(page).toHaveURL(/review\?item=item5/);
    await expect(page.getByRole("heading", { name: "Linking Harbor Card" })).toBeVisible();
  });

  test("Discard posts to the discard route", async ({ page }) => {
    let discarded = false;
    await openLive(page, REVIEW, {
      "GET /api/plaid/items/item5/preview": (r) => r.fulfill({ json: demoLinkPreview("item5") }),
      "POST /api/plaid/items/item5/discard": (r) => {
        discarded = true;
        return r.fulfill({ json: { ok: true } });
      },
    });
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByRole("button", { name: "Confirm discard" }).click();
    await expect(page.getByRole("heading", { name: "Link discarded" })).toBeVisible();
    expect(discarded).toBe(true);
  });

  test("a preview that cannot load offers Retry", async ({ page }) => {
    await openLive(page, REVIEW, {
      "GET /api/plaid/items/item5/preview": respond(500, { error: "down" }),
    });
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  });
});

for (const size of SIZES) {
  test.describe(`layout at ${size.width}`, () => {
    test.use({ viewport: size });

    test("accounts, figures and the action bar fit", async ({ page }) => {
      await openDemo(page, REVIEW);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: "Discard" }).scrollIntoViewIfNeeded();
      const box = await confirm(page).boundingBox();
      expect(box && box.x + box.width <= size.width).toBe(true);
    });
  });
}

test("going straight from one link review to another follows the item", async ({ page }) => {
  await openDemo(page, REVIEW);
  await expect(page.locator("main h1")).toHaveText("Harbor Card");
  await expect(page.locator(".px-acct").first()).toBeVisible();
  await goTo(page, "/settings/connections/review?item=item4");
  await expect(page.locator("main h1")).toHaveText("Cedar Credit Union");
  await goTo(page, REVIEW);
  await expect(page.locator("main h1")).toHaveText("Harbor Card");
});
