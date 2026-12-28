import { expect, type Locator, type Page, test } from "@playwright/test";
import { demoInvestments, demoPlaidItems, demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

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
  asOf: "2026-12-09",
  counted: [],
};

const preview = {
  itemId: "item9",
  status: "preview",
  netWorthCents: 6_000_000,
  earlierCents: { "monarch:lump": 6_000_000 },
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
    "POST /api/plaid/items/item9/discard": (route) => {
      sent.push("discard");
      return route.fulfill({ json: {} });
    },
    "POST /api/plaid/items/item9/confirm": (route) => {
      sent.push(route.request().postDataJSON());
      return route.fulfill({ json: { status: "linking", done: 0, total: 1, error: null } });
    },
  });
  return {
    card: page.getByRole("region", { name: "Old investments not replaced" }),
    worth: page.getByRole("region", { name: "Net worth" }),
  };
};

const NEW = "Nothing, new account";

const row = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

const replaces = (page: Page, name: string) =>
  row(page, name).getByRole("button", { name: /^Replaces/ });

const choose = async (page: Page, name: string, option: string) => {
  await replaces(page, name).click();
  await row(page, name)
    .getByRole("button", { name: new RegExp(`^${option}`) })
    .click();
};

const figure = (card: Locator, label: string) =>
  card.locator(".px-fig", { has: card.page().getByText(label, { exact: true }) }).locator(".v");

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

export const defineReplacedByTests = () => {
  test.use({ timezoneId: "UTC" });

  const offered = (plaidAccount: string, name: string, cents: number, ids: string[]) => ({
    ...account(plaidAccount, name, cents),
    match: {
      kind: "ambiguous",
      plaid: plaidAccount,
      candidates: ids.map((id) => ({ id, name: id === whole.id ? whole.name : "Old Roth" })),
    },
  });

  const single = (cents: number, ids = [whole.id]) => ({
    ...preview,
    accounts: [offered("p-401k", "Work 401(k)", cents, ids)],
  });

  const confirmed = async (page: Page, sent: unknown[]) => {
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect.poll(() => sent.length).toBe(1);
    return sent[0] as { matches: object; parts?: object; finished?: string[] };
  };

  for (const size of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    const shot = async (page: Page, name: string) => {
      await page.screenshot({
        path: `test-results/replaced-${name}-${size.width}-${page.context().browser()?.browserType().name()}.png`,
        animations: "disabled",
        fullPage: true,
      });
    };

    test(`splits an imported account at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      const sent: unknown[] = [];
      const { card, worth } = await open(page, { ...preview, awaiting: ["401(k)"] }, sent);
      await expect(row(page, "401(k)")).toContainText("Waiting for the bank");
      const waitingChip = await row(page, "401(k)").getByText("Waiting for the bank").boundingBox();
      expect(waitingChip?.width).toBeGreaterThan(100);
      await expect(row(page, "401(k)").getByRole("button")).toHaveCount(0);
      await expect(replaces(page, "Roth IRA")).toContainText("Choose");
      await expect(page.getByText("2 to pick")).toBeVisible();
      await expect(worth).toContainText("$60,000");
      await expect(worth).toContainText("-");
      await expect(worth).toBeInViewport({ ratio: 1 });
      await expect(card).toHaveCount(0);
      const confirm = page.getByRole("button", { name: "Confirm" });
      await expect(confirm).toBeDisabled();
      await shot(page, "1-first");
      await choose(page, "Roth IRA", NEW);
      await choose(page, "Brokerage", NEW);
      await expect(confirm).toBeEnabled();
      await expect(card).toHaveCount(0);
      await expect(worth).toContainText("$90,000");
      await expect(worth.locator(".chip.pos")).toContainText("$30,000");
      await expect(worth.locator(".chip.pos")).toHaveCSS("color", "rgb(31, 122, 82)");
      await choose(page, "Roth IRA", "Old investments");
      await choose(page, "Brokerage", "Old investments");
      await expect(figure(card, "Balance Dec 9")).toHaveText("$60,000");
      await expect(figure(card, "Replaced")).toHaveText("$30,000");
      await expect(figure(card, "Not replaced")).toHaveText("$30,000");
      await expect(worth.locator(".chip")).toHaveCount(0);
      await expect(card.getByRole("radio", { name: /^Keep \$30,000/ })).toBeChecked();
      await expect(card.getByRole("radio", { name: /^Remove \$30,000/ })).toBeDisabled();
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await shot(page, "2-picked");
      await confirm.click();
      await expect
        .poll(() => sent[0])
        .toMatchObject({ parts: { "p-roth": "monarch:lump", "p-brokerage": "monarch:lump" } });
      expect(sent[0]).not.toHaveProperty("finished");
    });

    test(`removes what is left once nothing waits at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      const sent: unknown[] = [];
      const loaded = { ...preview, accounts: preview.accounts.slice(0, 2) };
      const { card, worth } = await open(page, loaded, sent);
      await choose(page, "Roth IRA", "Old investments");
      await choose(page, "Brokerage", "Old investments");
      const remove = card.getByRole("radio", { name: /^Remove \$30,000/ });
      await card.getByText("Remove $30,000").click();
      await expect(remove).toBeChecked();
      await expect(remove).toHaveCSS("border-color", "rgb(196, 53, 43)");
      await expect(worth).toContainText("$30,000");
      await expect(worth.locator(".chip.neg")).toContainText("$30,000");
      await expect(worth.locator(".chip.neg svg")).toHaveCount(1);
      await shot(page, "3-remove");
      await page.getByRole("button", { name: "Confirm", exact: true }).click();
      await expect
        .poll(() => sent[0])
        .toMatchObject({
          parts: { "p-roth": "monarch:lump", "p-brokerage": "monarch:lump" },
          finished: ["monarch:lump"],
        });
    });

    test(`counts what replaced it earlier at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      const { card } = await open(
        page,
        { ...later, accounts: [account("p-work", "Work 401(k)", 1_000_000)] },
        [],
      );
      await expect(card).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Confirm" })).toBeDisabled();
      await choose(page, "Work 401(k)", "Old investments");
      await expect(figure(card, "Balance Dec 9")).toHaveText("$60,000");
      await expect(figure(card, "Replaced")).toHaveText("$40,000");
      await expect(figure(card, "Not replaced")).toHaveText("$20,000");
      await shot(page, "4-later");
    });

    test(`asks nothing once a bigger balance covers it at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      const loaded = { ...preview, accounts: [account("p-work", "Work 401(k)", 7_500_000)] };
      const { card, worth } = await open(page, loaded, []);
      await choose(page, "Work 401(k)", "Old investments");
      await expect(card).toHaveCount(0);
      await expect(worth.locator(".chip.pos")).toContainText("$15,000");
    });

    test(`fits long names and a missing balance at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      const name = "Supplementalexecutivedeferredcompensationsavingsplan of the Example Company";
      const loaded = {
        ...preview,
        accounts: [account("p-long", name, 123_456_789), account("p-401k", "401(k)", null)],
        wholes: [{ ...whole, name: `${name} imported` }],
      };
      const { card } = await open(page, loaded, []);
      await replaces(page, name).click();
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      const option = row(page, name).getByRole("button", { name: new RegExp(`^${NEW}`) });
      expect((await option.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await page.keyboard.press("Escape");
      await choose(page, name, "Supplemental");
      await expect(card).toHaveCount(0);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      for (const control of [
        replaces(page, name),
        page.getByRole("button", { name: "Confirm" }),
        page.getByRole("button", { name: "Discard" }),
      ])
        expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    });
  }

  for (const width of [761, 900, 1024])
    test(`keeps names and lists readable at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, preview, []);
      const name = await row(page, "Roth IRA").getByText("Roth IRA", { exact: true }).boundingBox();
      expect(name?.height).toBeLessThan(30);
      expect((await replaces(page, "Roth IRA").boundingBox())?.width).toBeGreaterThan(200);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });

  const sureClose = (cents: number) => ({
    ...preview,
    accounts: [
      {
        ...account("p-401k", "Work 401(k)", cents),
        match: { kind: "sure", plaid: "p-401k", monarch: whole.id },
      },
      account("p-roth", "Roth IRA", 50_000),
    ],
  });

  test("leaves Keep when the same old account is picked again", async ({ page }) => {
    const { card } = await open(page, sureClose(5_900_000), []);
    await choose(page, "Roth IRA", NEW);
    await card.getByText("Keep $1,000").click();
    await choose(page, "Work 401(k)", "Old investments");
    await expect(card.getByRole("radio", { name: /^Keep/ })).toBeChecked();
  });

  test("goes back to Keep when another account is added", async ({ page }) => {
    const { card } = await open(page, sureClose(5_900_000), []);
    await expect(card.getByRole("radio", { name: /^Remove/ })).toBeChecked();
    await choose(page, "Roth IRA", "Old investments");
    await expect(card.getByRole("radio", { name: /^Keep/ })).toBeChecked();
  });

  for (const [when, cents, checked] of [
    ["keeps Remove when nothing changed", 5_900_000, /^Remove/],
    ["goes back to Keep when the balance reads far lower", 3_000_000, /^Keep/],
  ] as const)
    test(`after a refused confirm, ${when}`, async ({ page }) => {
      const { card } = await open(page, sureClose(5_900_000), []);
      let refused = false;
      await page.route("**/api/plaid/items/item9/preview", (r) =>
        r.fulfill({ json: sureClose(refused ? cents : 5_900_000) }),
      );
      await page.route("**/api/plaid/items/item9/confirm", (r) => {
        refused = true;
        return r.fulfill({ status: 409, json: { error: "Balances changed", stale: true } });
      });
      await page.reload();
      await choose(page, "Roth IRA", NEW);
      await expect(card.getByRole("radio", { name: /^Remove/ })).toBeChecked();
      await page.getByRole("button", { name: "Confirm" }).click();
      await expect(page.getByRole("alert")).toContainText("Balances changed");
      await expect(card.getByRole("radio", { name: checked })).toBeChecked();
    });

  test("keeps the open list inside its field with long names", async ({ page }) => {
    const name = "Managed Rollover Individual Retirement Account For Long Term Savings";
    await open(
      page,
      {
        ...single(2_000_000),
        wholes: [whole, { ...whole, id: "monarch:long", name: `${name} imported` }],
      },
      [],
    );
    await replaces(page, "Work 401(k)").click();
    const list = await row(page, "Work 401(k)").locator(".menu-popover").boundingBox();
    const trigger = await replaces(page, "Work 401(k)").boundingBox();
    expect((list?.x ?? 0) + (list?.width ?? 0)).toBeLessThanOrEqual(
      (trigger?.x ?? 0) + (trigger?.width ?? 0) + 0.5,
    );
  });

  test("is answered by keyboard", async ({ page }) => {
    const { card } = await open(page, single(2_000_000), []);
    await replaces(page, "Work 401(k)").focus();
    await page.keyboard.press("Enter");
    await expect(row(page, "Work 401(k)").getByRole("button", { name: NEW })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(replaces(page, "Work 401(k)")).toContainText("Old investments");
    await expect(replaces(page, "Work 401(k)")).toBeFocused();
    await card.getByRole("radio", { name: /^Keep/ }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(card.getByRole("radio", { name: /^Remove/ })).toBeChecked();
  });

  test("forgets Remove when the answer moves to another old account", async ({ page }) => {
    const loaded = {
      ...single(2_000_000),
      wholes: [whole, { ...whole, id: "monarch:roth", name: "Old Roth", cents: 5_000_000 }],
    };
    const { card } = await open(page, loaded, []);
    await choose(page, "Work 401(k)", "Old investments");
    await card.getByText("Remove $40,000").click();
    await choose(page, "Work 401(k)", "Old Roth");
    await expect(card).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Old Roth not replaced" })).toContainText(
      "Keep $30,000",
    );
    await choose(page, "Work 401(k)", "Old investments");
    await expect(card.getByRole("radio", { name: /^Keep/ })).toBeChecked();
  });

  test("connects an investment account to the imported one it replaces", async ({ page }) => {
    const sent: unknown[] = [];
    const { card } = await open(page, single(5_900_000), sent);
    const added = row(page, "Work 401(k)");
    await expect(added).toContainText("$59,000");
    await expect(replaces(page, "Work 401(k)")).toContainText("Choose");
    await choose(page, "Work 401(k)", "Old investments");
    await card.getByText("Remove $1,000").click();
    await expect(added).toContainText("Matched");
    const body = await confirmed(page, sent);
    expect(body.matches).toEqual({ "p-401k": whole.id });
    expect(body).toMatchObject({ seen: { now: 6_000_000, after: 5_900_000, left: 0 } });
    expect(body).not.toHaveProperty("parts");
    expect(body).not.toHaveProperty("finished");
  });

  test("keeps amounts far apart as a part with the rest removed", async ({ page }) => {
    const sent: unknown[] = [];
    const { card, worth } = await open(page, single(2_000_000), sent);
    await choose(page, "Work 401(k)", "Old investments");
    await card.getByText("Remove $40,000").click();
    await expect(worth.locator(".chip.neg")).toContainText("$40,000");
    const body = await confirmed(page, sent);
    expect(body).toMatchObject({
      matches: { "p-401k": null },
      parts: { "p-401k": whole.id },
      finished: [whole.id],
    });
  });

  test("still offers an account that was removed before", async ({ page }) => {
    await open(page, single(2_000_000, [whole.id, "plaid:old"]), []);
    await replaces(page, "Work 401(k)").click();
    const options = row(page, "Work 401(k)").locator(".menu-option");
    await expect(options).toHaveText([NEW, "Old investments$60,000", "Old Roth"]);
  });

  test("starts on a sure match with close amounts", async ({ page }) => {
    const sent: unknown[] = [];
    const sure = {
      ...preview,
      accounts: [
        {
          ...account("p-401k", "Work 401(k)", 6_100_000),
          match: { kind: "sure", plaid: "p-401k", monarch: whole.id },
        },
      ],
    };
    const { card } = await open(page, sure, sent);
    await expect(replaces(page, "Work 401(k)")).toContainText("Old investments");
    await expect(row(page, "Work 401(k)")).toContainText("Matched");
    await expect(card).toHaveCount(0);
    expect((await confirmed(page, sent)).matches).toEqual({ "p-401k": whole.id });
  });

  const cardLink = (balance: number) => ({
    itemId: "item9",
    status: "preview",
    netWorthCents: 6_900_000,
    earlierCents: { "monarch:card": 2_500_000 },
    accounts: [
      {
        ...account("p-card", "Card", balance),
        type: "credit",
        match: { kind: "sure", plaid: "p-card", monarch: "monarch:card" },
      },
    ],
  });

  for (const [name, balance, difference] of [
    ["lower", 0, 1],
    ["the same", 2_500_000, 0],
  ] as const)
    test(`shows net worth now and after on any link, ${name}`, async ({ page }) => {
      const { worth } = await open(page, cardLink(balance), []);
      await expect(worth).toContainText("$69,000");
      await expect(worth.locator(".chip.neg")).toHaveCount(difference);
    });

  test("asks again before it discards", async ({ page }) => {
    const sent: unknown[] = [];
    await open(page, preview, sent);
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.getByRole("button", { name: "Confirm discard" })).toBeVisible();
    expect(sent).toEqual([]);
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByRole("button", { name: "Confirm discard" }).click();
    await expect.poll(() => sent).toEqual(["discard"]);
  });

  const ledgerAccount = (id: string, name: string, more: object) => ({
    id,
    source: "monarch",
    externalId: id,
    institution: "Harbor Invest",
    subtype: "",
    name,
    type: "investment",
    balanceCents: 2_000_000,
    updatedAt: "2026-11-09T12:00:00Z",
    ...more,
  });

  const openWhole = async (page: Page, id: string, closed: object = {}) => {
    const snapshot = demoSnapshot();
    const accounts = [
      ...snapshot.accounts,
      ledgerAccount("monarch:lump", "Old investments", {
        rest: { ofCents: 6_000_000, since: "2026-12-03" },
        balanceCents: 1_000_000,
        ...closed,
      }),
      ledgerAccount("plaid:roth", "Roth IRA", {
        source: "plaid",
        partOf: "monarch:lump",
        partCents: 5_000_000,
        partOn: "2026-12-03",
      }),
    ];
    await openLive(page, `/wealth/account/${encodeURIComponent(id)}`, {
      "GET /api/snapshot": respond(200, { ...snapshot, accounts }),
      "GET /api/investments/performance": respond(200, demoInvestments("2026-01-01", "2026-12-10")),
    });
  };

  test("shows what is left of a replaced account and which accounts took over", async ({
    page,
  }) => {
    await openWhole(page, "monarch:lump");
    await expect(page.getByText("Left of")).toBeVisible();
    await expect(page.getByText("$60,000")).toBeVisible();
    await expect(page.getByText("Updated", { exact: true })).toHaveCount(0);
    await expect(page.locator(".age-dot")).toHaveCount(0);
    await expect(page.getByText("Roth IRA now part of this, $50,000")).toBeVisible();
    await expect(page.getByText("$10,000", { exact: true })).toBeVisible();
    await page.screenshot({ path: "test-results/replaced-5-rest.png", animations: "disabled" });
  });

  test("opens a replaced account after it closed, from one of its parts", async ({ page }) => {
    await openWhole(page, "plaid:roth", { closedOn: "2026-12-05" });
    await page.getByRole("link", { name: "Old investments" }).click();
    await expect(page.getByText("Closed", { exact: true })).toBeVisible();
    await expect(page.getByText("Dec 5")).toBeVisible();
  });

  test("shows an account that waits for the bank on Connections", async ({ page }) => {
    await openLive(page, "/settings/connections", {
      "GET /api/plaid/items": respond(200, { items: [{ ...item, awaiting: ["401(k)"] }] }),
    });
    await expect(page.getByText("Waiting for the bank")).toBeVisible();
    await page.getByRole("button", { name: /Harbor Invest/ }).click();
    await expect(page.getByText("401(k)")).toBeVisible();
    await page.screenshot({ path: "test-results/replaced-7-waiting.png", animations: "disabled" });
  });

  for (const gone of [false, true]) {
    test(`keeps the ticks and the choice after balances change${gone ? ", less the one that is gone" : ""}`, async ({
      page,
    }) => {
      const sent: unknown[] = [];
      const loaded = { ...preview, accounts: preview.accounts.slice(0, 2) };
      const fresh = {
        ...loaded,
        accounts: [
          account("p-roth", "Roth IRA", 2_100_000),
          ...(gone ? [] : [account("p-brokerage", "Brokerage", 1_000_000)]),
        ],
      };
      let changed = false;
      const { card, worth } = await open(page, loaded, sent);
      await page.route("**/api/plaid/items/item9/preview", (r) =>
        r.fulfill({ json: changed ? fresh : loaded }),
      );
      await page.route("**/api/plaid/items/item9/confirm", (r) => {
        changed = true;
        return r.fulfill({
          status: 409,
          json: { error: "Balances changed. Check the new figures, then Confirm", stale: true },
        });
      });
      await page.reload();
      await choose(page, "Roth IRA", "Old investments");
      await choose(page, "Brokerage", "Old investments");
      await card.getByText("Remove $30,000").click();
      await page.getByRole("button", { name: "Confirm", exact: true }).click();
      await expect(page.getByRole("alert")).toContainText("Balances changed");
      await expect(replaces(page, "Roth IRA")).toContainText("Old investments");
      await expect(row(page, "Roth IRA")).toContainText("$21,000");
      await expect(card.getByRole("radio", { name: /^Keep/ })).toBeChecked();
      if (gone) await expect(row(page, "Brokerage")).toHaveCount(0);
      else await expect(replaces(page, "Brokerage")).toContainText("Old investments");
      await expect(worth.locator(".chip")).toHaveCount(0);
    });
  }

  const otherBank = {
    ...item,
    itemId: "item10",
    institutionName: "Harbor Savings",
    status: "preview",
  };

  const theirs = (cents: number | null) => ({
    ...preview,
    itemId: "item10",
    accounts: [account("p-ira", "Rollover IRA", cents)],
  });

  for (const [what, cents, why] of [
    ["has not been answered", 500_000, "not answered"],
    ["has no balance", null, "waiting for the bank"],
  ] as const) {
    for (const width of [390, 1280]) {
      test(`says why Remove is greyed when another bank's account ${what}, at ${width}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
        const loaded = {
          ...preview,
          accounts: preview.accounts.slice(0, 2),
          awaiting: ["Rollover IRA", "HSA"],
        };
        const { card } = await open(page, loaded, []);
        await page.route("**/api/plaid/items", (r) =>
          r.fulfill({
            json: {
              items: [
                item,
                otherBank,
                { ...item, itemId: "item11", institutionName: "Cedar", awaiting: ["HSA"] },
              ],
            },
          }),
        );
        await page.route("**/api/plaid/items/item10/preview", (r) =>
          r.fulfill({ json: theirs(cents) }),
        );
        await page.reload();
        await choose(page, "Roth IRA", "Old investments");
        await choose(page, "Brokerage", NEW);
        await expect(card.getByRole("radio", { name: /^Remove/ })).toBeDisabled();
        await expect(card).toContainText(`Rollover IRA, Harbor Savings, ${why} and 1 more`);
        await expect(card.getByRole("link", { name: "Rollover IRA" })).toHaveAttribute(
          "href",
          "#/settings/connections/review?item=item10",
        );
        for (const name of [/^Confirm/, "Discard"])
          await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
        const link = card.getByRole("link", { name: "Rollover IRA" });
        await link.evaluate((el) => el.scrollIntoView({ block: "center" }));
        await expect
          .poll(() =>
            link.evaluate((el) => {
              const box = el.getBoundingClientRect();
              return el.contains(document.elementFromPoint(box.x + 2, box.y + box.height / 2));
            }),
          )
          .toBe(true);
        await page.screenshot({
          path: `test-results/replaced-why-${cents === null ? "waiting" : "open"}-${width}.png`,
        });
      });
    }
  }

  test("adds no line when the waiting account is in the card", async ({ page }) => {
    const { card } = await open(page, { ...preview, awaiting: ["401(k)"] }, []);
    await choose(page, "Roth IRA", "Old investments");
    await expect(card.getByRole("radio", { name: /^Remove/ })).toBeDisabled();
    await expect(card.getByRole("link")).toHaveCount(0);
  });

  test("names no amount on a link that moves net worth under 50 cents", async ({ page }) => {
    const loaded = { ...preview, accounts: [account("p-roth", "Roth IRA", 49)] };
    const { card, worth } = await open(page, loaded, []);
    await choose(page, "Roth IRA", NEW);
    await expect(card).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Confirm" })).toBeEnabled();
    await expect(worth.locator(".chip")).toHaveCount(0);
  });
};
