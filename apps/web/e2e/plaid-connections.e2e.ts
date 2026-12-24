import { expect, type Page, test } from "@playwright/test";
import { demoPlaidItems } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";
import { finishLink, linkConfig, stubPlaidLink } from "./plaidLink.ts";

test.use({ timezoneId: "UTC" });

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
];

const bank = (page: Page, name: string) =>
  page.locator(".brow", { has: page.getByText(name, { exact: true }) });

// A scrolled panel slides back as it grows, so a button moves out from under the pointer.
test("a control in a panel that is still opening does not scroll the panel", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  // Long enough that the panel is still nearly shut when the button takes focus.
  await page.addStyleTag({ content: ".reveal { transition-duration: 600s !important; }" });
  const row = bank(page, "Example Bank");
  await row.getByRole("button", { name: "Accounts, Example Bank" }).click();
  await expect(row.locator(".reveal")).toHaveAttribute("data-open", "true");
  const inner = row.locator(".reveal-inner");
  // A panel that is already open would have nothing to scroll, and the check would prove nothing.
  expect(await inner.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
  await row.getByRole("button", { name: "Remove bank" }).focus();
  expect(await inner.evaluate((el) => el.scrollTop)).toBe(0);
});

test.describe("states", () => {
  const spinning = (page: Page, name: string) =>
    bank(page, name)
      .locator(".status-chip svg")
      .evaluate((el) => el.getAnimations().length);

  test("only the gathering icon turns, and not under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await openDemo(page, "/settings/connections");
    expect(await spinning(page, "Cedar Credit Union")).toBe(1);
    expect(await spinning(page, "Example Bank")).toBe(0);
    expect(await spinning(page, "Harbor Card")).toBe(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await spinning(page, "Cedar Credit Union")).toBe(0);
  });

  test("each bank shows its state and the action that fits", async ({ page }) => {
    await openDemo(page, "/settings/connections");
    await expect(page.locator(".brow")).toHaveCount(11);
    const synced = bank(page, "Example Bank");
    await expect(synced.getByRole("img", { name: "Synced" })).toBeVisible();
    await expect(synced).toContainText("Last synced");
    await expect(synced).toContainText("12 minutes ago");
    await expect(
      bank(page, "Cedar Credit Union").getByRole("img", { name: "Loading history" }),
    ).toBeVisible();
    await expect(bank(page, "Cedar Credit Union")).toContainText("42%");
    await expect(bank(page, "Cedar Credit Union").locator(".px-prog i")).toHaveCSS("width", /px/);
    await expect(
      bank(page, "Harbor Card").getByRole("img", { name: "Needs review" }),
    ).toBeVisible();
    await expect(bank(page, "Harbor Card").getByRole("button", { name: "Review" })).toBeVisible();
    await expect(
      bank(page, "Example Card Co").getByRole("img", { name: "Sign in needed" }),
    ).toBeVisible();
    await expect(
      bank(page, "Example Card Co").getByRole("button", { name: "Sign in" }),
    ).toBeVisible();
    await expect(
      bank(page, "Lakeview Bank").getByRole("img", { name: "Expires Dec 21" }),
    ).toBeVisible();
    await expect(
      bank(page, "Lakeview Bank").getByRole("button", { name: "Reconnect" }),
    ).toBeVisible();
    await expect(bank(page, "Maple Savings").getByRole("img", { name: "Bank down" })).toBeVisible();
    await expect(bank(page, "Maple Savings")).toContainText("Yesterday, 6:02 AM");
    await expect(bank(page, "Orchard IRA").getByRole("img", { name: "Paused" })).toBeVisible();
    await expect(bank(page, "Orchard IRA").getByRole("button", { name: "Resume" })).toBeVisible();
    await expect(
      bank(page, "Pinecrest Mortgage").getByRole("img", { name: "Revoked" }),
    ).toBeVisible();
    await expect(
      bank(page, "Pinecrest Mortgage").getByRole("button", { name: "Remove" }),
    ).toBeVisible();
    await expect(bank(page, "Example Brokerage")).toContainText("New accounts");
  });

  test("the page shows no cost, no raw codes and no dashes", async ({ page }) => {
    await openDemo(page, "/settings/connections");
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/cost|ITEM_LOGIN_REQUIRED|INSTITUTION_DOWN|—|–/i);
  });

  test("Review opens the link review for that bank", async ({ page }) => {
    await openDemo(page, "/settings/connections");
    await bank(page, "Harbor Card").getByRole("button", { name: "Review" }).click();
    await expect(page).toHaveURL(/#\/settings\/connections\/review\?item=item5/);
    await expect(page.locator("main h1")).toHaveText("Harbor Card");
  });

  test("demo actions never leave the app", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    await openDemo(page, "/settings/connections");
    await bank(page, "Example Card Co")
      .getByRole("button", { name: "Sign in" })
      .click({ force: true });
    await page.getByRole("button", { name: "Add bank" }).click({ force: true });
    expect(
      requests.filter((u) => u.includes("link-token") || u.includes("plaid.com")),
    ).toHaveLength(0);
  });
});

test.describe("accounts", () => {
  test("Accounts opens the list and Keep by statement switches one to manual", async ({ page }) => {
    const patches: unknown[] = [];
    await openLive(page, "/settings/connections", {
      "PATCH /api/accounts/brokerage": (r) => {
        patches.push(r.request().postDataJSON());
        return r.fulfill({ json: {} });
      },
      "GET /api/plaid/items": (r) => r.fulfill({ json: { items: demoPlaidItems() } }),
    });
    const row = bank(page, "Example Brokerage");
    const toggle = row.getByRole("button", { name: "Accounts" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const first = row.locator(".px-ar").first();
    await first.getByRole("button", { name: "Keep by statement" }).click();
    await expect(first).toContainText("By statement");
    expect(patches).toEqual([{ source: "manual" }]);
  });
});

test.describe("live actions", () => {
  test("Sign in reconnects in update mode and makes no new item", async ({ page }) => {
    await stubPlaidLink(page);
    const calls: { path: string; body: unknown }[] = [];
    const spy = (path: string, reply: unknown) => (r: import("@playwright/test").Route) => {
      calls.push({ path, body: r.request().postDataJSON() });
      return r.fulfill({ json: reply });
    };
    await openLive(page, "/settings/connections", {
      "GET /api/plaid/items": (r) => r.fulfill({ json: { items: demoPlaidItems() } }),
      "POST /api/plaid/link-token": spy("link-token", { linkToken: "link-update" }),
      "POST /api/plaid/items/item2/repaired": spy("repaired", { ok: true }),
      "POST /api/plaid/exchange": spy("exchange", { itemId: "x" }),
    });
    await bank(page, "Example Card Co").getByRole("button", { name: "Sign in" }).click();
    await expect.poll(() => linkConfig(page)).toMatchObject({ token: "link-update" });
    await finishLink(page, "public-1", { name: "Example Card Co", institution_id: "ins_9" });
    await expect.poll(() => calls.map((c) => c.path)).toEqual(["link-token", "repaired"]);
    expect(calls[0]?.body).toEqual({ itemId: "item2" });
  });

  test("Add bank sends the institution id and a duplicate says to reconnect", async ({ page }) => {
    await stubPlaidLink(page);
    const bodies: unknown[] = [];
    await openLive(page, "/settings/connections", {
      "GET /api/plaid/items": (r) => r.fulfill({ json: { items: demoPlaidItems() } }),
      "POST /api/plaid/link-token": (r) => r.fulfill({ json: { linkToken: "link-new" } }),
      "POST /api/plaid/exchange": (r) => {
        bodies.push(r.request().postDataJSON());
        return respond(409, { error: "Use Reconnect", itemId: "item1" })(r);
      },
    });
    await page.getByRole("button", { name: "Add bank" }).click();
    await expect.poll(() => linkConfig(page)).toMatchObject({ token: "link-new" });
    await finishLink(page, "public-2", { name: "Example Bank", institution_id: "ins_1" });
    await expect(page.getByText("Use Reconnect")).toBeVisible();
    expect(bodies).toEqual([
      { public_token: "public-2", institution_name: "Example Bank", institution_id: "ins_1" },
    ]);
  });

  test("Resume posts and the bank reads Synced", async ({ page }) => {
    let resumed = false;
    await openLive(page, "/settings/connections", {
      "GET /api/plaid/items": (r) =>
        r.fulfill({
          json: {
            items: demoPlaidItems().map((i) =>
              i.itemId === "item8" && resumed ? { ...i, status: "live" } : i,
            ),
          },
        }),
      "POST /api/plaid/items/item8/resume": (r) => {
        resumed = true;
        return r.fulfill({ json: { ok: true } });
      },
    });
    await bank(page, "Orchard IRA").getByRole("button", { name: "Resume" }).click();
    await expect(bank(page, "Orchard IRA").getByRole("img", { name: "Synced" })).toBeVisible();
    await expect(bank(page, "Orchard IRA").getByRole("button", { name: "Resume" })).toHaveCount(0);
  });

  test("Remove on a revoked bank stages, offers Undo and then deletes", async ({ page }) => {
    const deleted: string[] = [];
    await openLive(page, "/settings/connections", {
      "GET /api/plaid/items": (r) => r.fulfill({ json: { items: demoPlaidItems() } }),
      "DELETE /api/plaid/items/item9": (r) => {
        deleted.push("item9");
        return r.fulfill({ json: { ok: true } });
      },
    });
    await bank(page, "Pinecrest Mortgage").getByRole("button", { name: "Remove" }).click();
    await expect(bank(page, "Pinecrest Mortgage")).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(bank(page, "Pinecrest Mortgage")).toHaveCount(1);
    expect(deleted).toEqual([]);
  });

  test("a failed load of items still shows the page", async ({ page }) => {
    await openLive(page, "/settings/connections", {
      "GET /api/plaid/items": respond(500, { error: "down" }),
    });
    await expect(page.locator("main h1")).toHaveText("Connections");
  });
});

test.describe("oauth return", () => {
  test("resumes Link with the received redirect URI and finishes the link", async ({ page }) => {
    await stubPlaidLink(page);
    const bodies: unknown[] = [];
    await page.route("**/api/plaid/exchange", (r) => {
      bodies.push(r.request().postDataJSON());
      return r.fulfill({ json: { itemId: "x" } });
    });
    await page.addInitScript(() =>
      sessionStorage.setItem("ingot-plaid-link", JSON.stringify({ token: "link-oauth" })),
    );
    await page.goto("/connect/oauth?oauth_state_id=abc");
    await expect.poll(() => linkConfig(page)).toMatchObject({ token: "link-oauth" });
    const config = (await linkConfig(page)) as { receivedRedirectUri: string };
    expect(config.receivedRedirectUri).toContain("/connect/oauth?oauth_state_id=abc");
    await finishLink(page, "public-3", { name: "Example Bank", institution_id: "ins_1" });
    await expect(page).toHaveURL(/#\/settings\/connections/);
    expect(bodies).toEqual([
      { public_token: "public-3", institution_name: "Example Bank", institution_id: "ins_1" },
    ]);
  });

  test("without a saved link it says so and offers the way back", async ({ page }) => {
    await page.goto("/connect/oauth?oauth_state_id=abc");
    await expect(page.getByRole("heading", { name: "Link expired" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to Connections" })).toBeVisible();
  });
});

for (const size of SIZES) {
  test.describe(`layout at ${size.width}`, () => {
    test.use({ viewport: size });

    test("rows and actions fit with no sideways scroll", async ({ page }) => {
      await openDemo(page, "/settings/connections");
      await bank(page, "Example Brokerage").getByRole("button", { name: "Accounts" }).click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      for (const name of ["Review", "Sign in", "Reconnect", "Resume", "Remove"]) {
        const box = await page.getByRole("button", { name, exact: true }).first().boundingBox();
        expect(box && box.x + box.width <= size.width).toBe(true);
      }
    });
  });
}

test("Add bank failing shows one plain line and the Plaid code behind Details", async ({
  page,
}) => {
  await openLive(page, "/settings/connections", {
    "GET /api/plaid/items": (r) => r.fulfill({ json: { items: demoPlaidItems() } }),
    "POST /api/plaid/link-token": respond(502, {
      error: "EXAMPLE_PLAID_CODE",
      message: "example plaid message",
    }),
  });
  await page.getByRole("button", { name: "Add bank" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toHaveText("Plaid couldn't start. Try again in a minute.");
  await expect(page.getByText("EXAMPLE_PLAID_CODE")).toHaveCount(0);
  const details = page.locator(".px-details", { hasText: "example plaid message" });
  await expect(details.getByText("example plaid message")).toBeHidden();
  await details.getByText("Details").click();
  await expect(details.getByText("example plaid message")).toBeVisible();
});

test("status shows as an icon with the word kept for screen readers", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  const row = page.locator(".brow", { has: page.getByText("Example Bank", { exact: true }) });
  const chip = row.getByRole("img", { name: "Synced" });
  await expect(chip).toHaveAttribute("title", "Synced");
  await expect(chip.locator("svg")).toBeVisible();
  await expect(chip).toHaveText("");
  await expect(page.locator(".conn-row").first().getByRole("img")).toHaveAttribute("title", /.+/);
});
