import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { defineAccountLayoutTests, openFromWealth, panel } from "./accountPageSuite.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ reducedMotion: "reduce" });

defineAccountLayoutTests("chromium");

const ids = (page: Page, scope: string) =>
  page
    .locator(`${scope} [data-tx-id]`)
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-tx-id")));

const wealthBalances = async (page: Page) => {
  await openDemo(page, "/wealth");
  await expect(page.locator("a[data-account-id]")).toHaveCount(8);
  return page.locator("a[data-account-id]").evaluateAll((links) =>
    links.map((a) => ({
      id: a.getAttribute("data-account-id") ?? "",
      balance: a.closest("tr")?.querySelector("td.balance")?.textContent ?? "",
    })),
  );
};

test("a click opens the panel, Open as page opens the page and Wealth goes back", async ({
  page,
}) => {
  await openFromWealth(page, "checking");
  await expect(page).toHaveURL(/#\/wealth\?account=checking/);
  await expect(panel(page).getByRole("heading", { level: 2 }).first()).toHaveText("Checking 1001");
  await panel(page).getByRole("link", { name: "Open as page" }).click();
  await expect(page).toHaveURL(/#\/wealth\/account\/checking$/);
  await expect(page.locator("main h1")).toHaveText("Checking 1001");
  await page.locator(".obj-back").click();
  await expect(page).toHaveURL(/#\/wealth$/);
  await expect(panel(page)).toHaveCount(0);
});

test("a modified click opens the account page in a new tab", async ({ page, context }) => {
  await openDemo(page, "/wealth");
  const opened = context.waitForEvent("page");
  await page.locator('a[data-account-id="checking"]').click({ modifiers: ["ControlOrMeta"] });
  await expect(await opened).toHaveURL(/#\/wealth\/account\/checking$/);
  await expect(panel(page)).toHaveCount(0);
});

test("the keyboard opens the panel and Escape returns focus to the name", async ({ page }) => {
  await openDemo(page, "/wealth");
  const link = page.locator('a[data-account-id="savings"]');
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(link).toBeFocused();
});

for (const cents of [false, true]) {
  test(`every Balance equals its Wealth cell with Show cents ${cents ? "on" : "off"}`, async ({
    page,
  }) => {
    if (cents) {
      await openDemo(page, "/settings/display");
      await page.locator("label.switch", { hasText: "Show cents" }).click();
      await expect(page.getByRole("switch", { name: "Show cents" })).toBeChecked();
    }
    const listed = await wealthBalances(page);
    expect(listed.every((a) => a.balance.includes(".") === cents)).toBe(true);
    for (const { id, balance } of listed) {
      await openDemo(page, `/wealth/account/${id}`);
      await expect(page.locator(".obj-figure .value")).toHaveText(balance);
    }
  });
}

test("Transactions match the Transactions screen for that account", async ({ page }) => {
  await openFromWealth(page, "checking");
  const listed = await ids(page, "[data-account-transactions]");
  expect(listed.length).toBeGreaterThan(0);
  expect(listed.length).toBeLessThanOrEqual(10);
  await panel(page).getByRole("link", { name: "All transactions" }).click();
  await expect(page).toHaveURL(/#\/spending\/transactions\?acct=checking$/);
  await expect(page.locator("main [data-tx-id]").first()).toBeVisible();
  expect((await ids(page, "main")).slice(0, listed.length)).toEqual(listed);
});

test("an account with no loaded rows still offers All transactions", async ({ page }) => {
  await openFromWealth(page, "brokerage");
  await expect(panel(page).locator("[data-holding] .obj-row-main")).toHaveText([
    "VTI",
    "VXUS",
    "BND",
  ]);
  await expect(panel(page).locator("[data-account-transactions] .tx-main")).toHaveCount(0);
  await panel(page).getByRole("link", { name: "All transactions" }).click();
  await expect(page).toHaveURL(/transactions\?acct=brokerage/);
  await openDemo(page, "/wealth/account/auto");
  await expect(page.locator(".obj-figure .value")).toBeVisible();
  await expect(page.getByRole("region", { name: "Holdings" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "All transactions" })).toBeVisible();
});

test("a rename shows in Wealth and the drawer, and Undo restores it", async ({ page }) => {
  await openFromWealth(page, "checking");
  const head = panel(page).getByRole("heading", { level: 2 }).first();
  await head.hover();
  await panel(page).getByRole("button", { name: "Edit name" }).click();
  await page.keyboard.press("Escape");
  await expect(head).toHaveText("Checking 1001");
  await panel(page).getByRole("button", { name: "Edit name" }).click();
  await panel(page).getByRole("textbox", { name: "Name for Checking 1001" }).fill("Daily money");
  await page.keyboard.press("Enter");
  await expect(head).toHaveText("Daily money");
  await expect(page.locator('a[data-account-id="checking"]')).toHaveText("Daily money");
  await panel(page).locator("[data-account-transactions] .tx-main").first().click();
  await expect(page.locator(".panel-source")).toContainText("Daily money");
  await expect(page.locator("[data-open-account]")).toHaveCount(0);
  await page.getByRole("button", { name: "Close details" }).click();
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(head).toHaveText("Checking 1001");
});

test("the drawer Account line opens that account's panel", async ({ page }) => {
  await openDemo(page, "/spending/transactions?acct=checking");
  await page.locator("main .tx-main").first().click();
  const line = page.locator("[data-open-account]");
  await expect(line).toHaveText("Checking 1001");
  await line.click();
  await expect(page).toHaveURL(/account=checking/);
  await expect(panel(page).getByRole("heading", { level: 2 }).first()).toHaveText("Checking 1001");
  await expect(page.getByRole("complementary", { name: "Transaction details" })).toHaveCount(0);
});

test("the drawer Account link is easy to tap and takes one line", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openDemo(page, "/spending/transactions");
  await page.locator("[data-tx-open]").first().click();
  const link = page.locator("[data-open-account]");
  const tapArea = () =>
    link.evaluate((a) => {
      const box = a.getBoundingClientRect();
      const middle = box.top + box.height / 2;
      return {
        tall: box.height >= 44,
        oneLine: (a.parentElement?.getBoundingClientRect().height ?? 0) <= 20,
        hit: [middle - 20, middle + 20].every(
          (y) => document.elementFromPoint(box.left + 10, y) === a,
        ),
      };
    });
  await expect.poll(tapArea).toEqual({ tall: true, oneLine: true, hit: true });
});

test("a closed or unknown account page lands on Wealth", async ({ page }) => {
  for (const id of ["monarch%3Ahistory-1", "nope"]) {
    await openDemo(page, `/wealth/account/${id}`);
    await expect(page).toHaveURL(/#\/wealth$/);
  }
});

const renameTo = async (page: Page, from: string, to: string) => {
  await panel(page).getByRole("heading", { level: 2 }).first().hover();
  await panel(page).getByRole("button", { name: "Edit name" }).click();
  await panel(page)
    .getByRole("textbox", { name: `Name for ${from}` })
    .fill(to);
  await page.keyboard.press("Enter");
};

test("clearing a name that was never set says nothing", async ({ page }) => {
  await openFromWealth(page, "checking");
  await renameTo(page, "Checking 1001", " ");
  await expect(panel(page).getByRole("heading", { level: 2 }).first()).toHaveText("Checking 1001");
  await expect(page.locator(".toast")).toHaveCount(0);
});

test("Undo leaves a later rename alone", async ({ page }) => {
  await openFromWealth(page, "checking");
  await renameTo(page, "Checking 1001", "Daily money");
  await panel(page).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Rename Daily money" }).click();
  await page.getByRole("textbox", { name: "Name for Daily money" }).fill("Bills money");
  await page.keyboard.press("Enter");
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator('a[data-account-id="checking"]')).toHaveText("Bills money");
});

const replacedTwice = () => {
  const snapshot = demoSnapshot();
  const old = snapshot.accounts.find((a) => a.id === "checking");
  if (!old) throw new Error("No demo checking account");
  snapshot.accounts.push(
    { ...old, id: "older", name: "First", closedOn: "2026-01-01", replacedById: "middle" },
    { ...old, id: "middle", name: "Second", closedOn: "2026-02-01", replacedById: "checking" },
  );
  return { "GET /api/snapshot": (r: Route) => r.fulfill({ json: snapshot }) };
};

for (const [address, lands] of [
  ["/wealth/account/older", /#\/wealth\/account\/checking$/],
  ["/wealth?account=older", /#\/wealth\?account=checking$/],
] as const) {
  test(`${address} ends at the account that is live now`, async ({ page }) => {
    await openLive(page, address, replacedTwice());
    await expect(page).toHaveURL(lands);
    await expect(page.locator(".obj-figure .value")).toBeVisible();
  });
}
