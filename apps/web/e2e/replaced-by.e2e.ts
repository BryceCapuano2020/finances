import { expect, type Page, test } from "@playwright/test";
import { demoInvestments, demoPlaidItems, demoSnapshot } from "../src/fixtures.ts";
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
    const { card, worth } = await open(page, { ...preview, awaiting: ["401(k)"] }, sent);
    await expect(card.getByRole("checkbox", { name: /401/ })).toBeDisabled();
    await expect(worth).toContainText("$60,000");
    await expect(worth).not.toContainText("$90,000");
    await expect(worth).toContainText("-");
    await expect(worth).toBeInViewport({ ratio: 1 });
    const waiting = page.getByRole("region", { name: "401(k)", exact: true });
    await expect(waiting).toContainText("Waiting for the bank");
    await expect(waiting.getByRole("radio")).toHaveCount(0);
    const confirm = page.getByRole("button", { name: "Confirm" });
    await expect(confirm).toBeDisabled();
    await expect(page.getByText("Ready", { exact: true })).toHaveCount(0);
    await shot(page, "1-first");
    await card.getByRole("checkbox", { name: "None of these" }).click();
    await expect(confirm).toBeEnabled();
    await expect(worth).toContainText("$90,000");
    await expect(worth.locator(".pos")).toHaveText("+$30,000");
    await expect(worth.locator(".pos")).toHaveCSS("color", "rgb(31, 122, 82)");
    await expect(confirm).toHaveAccessibleName("Confirm +$30,000");
    await card.getByRole("checkbox", { name: /Roth/ }).click();
    await card.getByRole("checkbox", { name: /Brokerage/ }).click();
    await expect(card).toContainText("$30,000");
    await expect(worth).not.toContainText("$90,000");
    await expect(worth.locator(".caution")).toHaveCount(0);
    await expect(confirm).toHaveAccessibleName("Confirm");
    await expect(page.getByRole("region", { name: "Roth IRA", exact: true })).toContainText(
      "Part of Old investments",
    );
    await expect(card.getByRole("radio", { name: "More to come" })).toBeChecked();
    await expect(card.getByRole("radio", { name: "That was all" })).toBeDisabled();
    await shot(page, "2-ticked");
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect
      .poll(() => sent[0])
      .toMatchObject({ parts: { "p-roth": "monarch:lump", "p-brokerage": "monarch:lump" } });
    expect(sent[0]).not.toHaveProperty("finished");
  });

  test(`takes that was all once nothing waits at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    const sent: unknown[] = [];
    const loaded = { ...preview, accounts: preview.accounts.slice(0, 2) };
    const { card, worth } = await open(page, loaded, sent);
    await card.getByRole("checkbox", { name: /Roth/ }).click();
    await card.getByRole("checkbox", { name: /Brokerage/ }).click();
    await card.getByRole("radio", { name: "That was all" }).click();
    await expect(card).toContainText("Removed on");
    await expect(worth).toContainText("$30,000");
    await expect(worth.locator(".caution")).toHaveText("-$30,000");
    await shot(page, "3-all");
    await page.getByRole("button", { name: "Confirm -$30,000", exact: true }).click();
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

test("connects an investment account to the imported one in the card alone", async ({ page }) => {
  const sent: unknown[] = [];
  const { card } = await open(page, single(5_900_000), sent);
  const row = page.getByRole("region", { name: "Work 401(k)", exact: true });
  await expect(row).toContainText("$59,000");
  await expect(row.getByRole("radio")).toHaveCount(0);
  await card.getByRole("checkbox", { name: /Work/ }).click();
  await expect(row).toContainText("Part of Old investments");
  await card.getByRole("radio", { name: "That was all" }).click();
  await expect(row).toContainText("Matched");
  const body = await confirmed(page, sent);
  expect(body.matches).toEqual({ "p-401k": whole.id });
  expect(body).toMatchObject({ seen: { now: 6_000_000, after: 5_900_000, left: 0 } });
  expect(body).not.toHaveProperty("parts");
  expect(body).not.toHaveProperty("finished");
});

test("keeps amounts far apart as a part with the rest removed", async ({ page }) => {
  const sent: unknown[] = [];
  const { card, worth } = await open(page, single(2_000_000), sent);
  await card.getByRole("checkbox", { name: /Work/ }).click();
  await card.getByRole("radio", { name: "That was all" }).click();
  await expect(worth.locator(".caution")).toHaveText("-$40,000");
  const body = await confirmed(page, sent);
  expect(body).toMatchObject({
    matches: { "p-401k": null },
    parts: { "p-401k": whole.id },
    finished: [whole.id],
  });
});

test("still offers an account that was removed before", async ({ page }) => {
  await open(page, single(2_000_000, [whole.id, "plaid:old"]), []);
  const row = page.getByRole("region", { name: "Work 401(k)", exact: true });
  await expect(row.getByRole("radio")).toHaveCount(2);
  await expect(row.getByRole("radio", { name: "Old Roth" })).toBeVisible();
  await expect(row.getByRole("radio", { name: whole.name })).toHaveCount(0);
});

test("ticks a sure match with close amounts by itself", async ({ page }) => {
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
  await expect(card.getByRole("checkbox", { name: /Work/ })).toBeChecked();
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
  ["lower", 0, ["-$25,000"]],
  ["the same", 2_500_000, []],
] as const)
  test(`shows net worth now and after on any link, ${name}`, async ({ page }) => {
    const { worth } = await open(page, cardLink(balance), []);
    await expect(worth).toContainText("$69,000");
    await expect(worth.locator(".caution")).toHaveText([...difference]);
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

test("shows what is left of a replaced account and which accounts took over", async ({ page }) => {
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
    await card.getByRole("checkbox", { name: /Roth/ }).click();
    await card.getByRole("checkbox", { name: /Brokerage/ }).click();
    await card.getByRole("radio", { name: "That was all" }).click();
    await page.getByRole("button", { name: /^Confirm/ }).click();
    await expect(page.getByRole("alert")).toContainText("Balances changed");
    await expect(card.getByRole("checkbox", { name: /Roth/ })).toBeChecked();
    await expect(card.getByRole("radio", { name: "That was all" })).toBeChecked();
    await expect(card).toContainText("$21,000");
    if (gone) await expect(card.getByRole("checkbox", { name: /Brokerage/ })).toHaveCount(0);
    else await expect(card.getByRole("checkbox", { name: /Brokerage/ })).toBeChecked();
    await expect(worth.locator(".caution")).toHaveText(gone ? "-$39,000" : "-$29,000");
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
  for (const width of [390, 1440]) {
    test(`says why that was all is greyed when another bank's account ${what}, at ${width}`, async ({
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
      await card.getByRole("checkbox", { name: /Roth/ }).click();
      await expect(card.getByRole("radio", { name: "That was all" })).toBeDisabled();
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
  await card.getByRole("checkbox", { name: /Roth/ }).click();
  await expect(card.getByRole("radio", { name: "That was all" })).toBeDisabled();
  await expect(card.getByRole("link")).toHaveCount(0);
});

test("names no amount on a link that moves net worth under 50 cents", async ({ page }) => {
  const loaded = { ...preview, accounts: [account("p-roth", "Roth IRA", 49)] };
  const { card, worth } = await open(page, loaded, []);
  await card.getByRole("checkbox", { name: "None of these" }).click();
  await expect(page.getByRole("button", { name: /^Confirm/ })).toHaveAccessibleName("Confirm");
  await expect(worth).not.toContainText("Change");
});
