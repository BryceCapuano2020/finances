import { type AccountType, headlineFigures } from "@finances/core";
import { d1Ledger, type OverridableLedger } from "../../src/db/ledger.ts";
import { plaidConfig } from "../../src/sources/plaid/client.ts";
import { type Confirmation, startHeldLink } from "../../src/sources/plaid/link-confirm.ts";
import type { PlaidAccount, PlaidTransaction } from "../../src/sources/plaid/map.ts";
import { plaidRoutes } from "../../src/sources/plaid/routes.ts";
import { runPlaidSync } from "../../src/sources/plaid/source.ts";
import { makeAccount, makeCategory, makeTransaction } from "../builders.ts";
import { testD1 } from "../d1.ts";
import { executionCtx, fakePlaid, plaidEnv, seedItem } from "./fake.ts";

export const NOW = new Date("2030-11-20T12:00:00Z");
const TODAY = "2030-11-20";

const PLAID_KIND: Record<string, { type: string; subtype: string }> = {
  cash: { type: "depository", subtype: "savings" },
  credit: { type: "credit", subtype: "credit card" },
  investment: { type: "investment", subtype: "brokerage" },
  loan: { type: "loan", subtype: "student" },
};

export interface Arrival {
  key: string;
  type: AccountType;
  mask: string;
  balanceCents: number;
  twin: boolean;
  charges: { day: number; cents: number }[];
}

export const arrival = (key: string, over: Partial<Arrival> = {}): Arrival => ({
  key,
  type: "cash",
  mask: "2222",
  balanceCents: 500_000,
  twin: true,
  charges: [
    { day: 3, cents: 4_100 },
    { day: 3, cents: 4_100 },
    { day: 9, cents: 2_500 },
  ],
  ...over,
});

const owed = (a: Arrival) => a.type === "credit" || a.type === "loan";

const dayOf = (day: number) => `2030-11-${String(day).padStart(2, "0")}`;

const bankAccount = (a: Arrival): PlaidAccount =>
  ({
    account_id: a.key,
    name: `Account ${a.key}`,
    mask: a.mask,
    ...PLAID_KIND[a.type],
    balances: { current: a.balanceCents / 100, available: null, limit: null },
  }) as PlaidAccount;

export const bankRows = (a: Arrival): PlaidTransaction[] =>
  a.charges.map((c, i) => ({
    transaction_id: `${a.key}-t${i}`,
    account_id: a.key,
    amount: c.cents / 100,
    date: dayOf(c.day),
    name: `SHOP ${a.key} ${i}`,
    merchant_name: `Shop ${a.key} ${i}`,
    pending: false,
  }));

const EXISTING = arrival("chk", { mask: "1111", balanceCents: 100_000, charges: [] });

export const heldWorld = async (arrivals: Arrival[], later: PlaidTransaction[] = []) => {
  const db = testD1();
  const ledger = d1Ledger(db, () => NOW.toISOString());
  const items = await seedItem(db);
  await ledger.upsertCategories([makeCategory({ id: "food", name: "Food" })]);
  const twins = arrivals.filter((a) => a.twin);
  await ledger.upsertAccounts([
    makeAccount({
      id: "plaid:chk",
      source: "plaid",
      externalId: "chk",
      institution: "Test Bank",
      mask: "1111",
    }),
    ...twins.map((a) =>
      makeAccount({
        id: `monarch:${a.key}`,
        externalId: a.key,
        name: `Old ${a.key} (...${a.mask})`,
        institution: "Test Bank",
        type: a.type,
        balanceCents: owed(a) ? -a.balanceCents : a.balanceCents,
      }),
    ),
  ]);
  await ledger.upsertTransactions(
    twins.flatMap((a) =>
      a.charges.map((c, i) =>
        makeTransaction({
          id: `monarch:${a.key}-r${i}`,
          accountId: `monarch:${a.key}`,
          date: dayOf(c.day),
          amountCents: -c.cents,
          merchant: `Shop ${a.key} ${i}`,
          rawDescription: `SHOP ${a.key} ${i}`,
          categoryId: "food",
        }),
      ),
    ),
  );
  await items.linkAccounts("item-1", ["plaid:chk"]);
  await items.setProducts("item-1", ["transactions", "investments"]);
  await items.markDatedByPurchase("item-1");
  await items.saveCursor("item-1", "c0", NOW.toISOString());

  const listed = [EXISTING, ...arrivals];
  const invested = arrivals.filter((a) => a.type === "investment");
  const gone: { transaction_id: string }[] = [];
  const page = (added: PlaidTransaction[]) => ({
    added,
    modified: [],
    removed: gone,
    next_cursor: "c1",
    has_more: false,
    transactions_update_status: "HISTORICAL_UPDATE_COMPLETE",
  });
  const fake = fakePlaid({
    "/accounts/get": () => ({ accounts: listed.map(bankAccount) }),
    "/transactions/sync": (body: Record<string, unknown>) =>
      page(body.cursor === "c1" ? later : [...listed.flatMap(bankRows), ...later]),
    "/investments/holdings/get": {
      holdings: invested.map((a) => ({
        account_id: a.key,
        security_id: "s1",
        quantity: 2,
        institution_price: 10,
        institution_value: 20,
        cost_basis: 15,
      })),
      securities: [{ security_id: "s1", ticker_symbol: "SYN", name: "Synthetic Fund" }],
    },
    "/investments/transactions/get": (body: Record<string, unknown>) => {
      const ids = (body.options as { account_ids: string[] }).account_ids;
      const flows = ids.map((id) => ({
        investment_transaction_id: `${id}-flow`,
        account_id: id,
        date: dayOf(5),
        amount: -30,
        quantity: 0,
        type: "cash",
        subtype: "deposit",
      }));
      return { investment_transactions: flows, total_investment_transactions: flows.length };
    },
  });
  const env = plaidEnv(db);
  const deps = { fetch: fake.fetchFn, now: () => NOW };
  const config = await plaidConfig(env, deps);
  if (!config) throw new Error("not configured");

  const sync = async () => {
    await items.requestSync("item-1", NOW.toISOString());
    const result = await runPlaidSync(env, deps);
    if (!result?.ok) throw new Error(result?.error ?? "sync failed");
  };
  const send = async (path: string, body?: unknown) => {
    const run = executionCtx();
    const res = await plaidRoutes(deps).request(
      path,
      body === undefined
        ? {}
        : {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          },
      env,
      run.ctx,
    );
    await run.done();
    return res;
  };
  const figures = async () => {
    const { netWorthCents, spentCents } = headlineFigures(
      await ledger.snapshot("2030-01-01", TODAY),
      TODAY,
    );
    return { netWorthCents, spentCents };
  };
  const column = async (sql: string) =>
    (await db.prepare(sql).all<{ v: string }>()).results.map((r) => r.v).sort();
  const everywhere = async (key: string) =>
    (
      await Promise.all(
        [
          "SELECT id AS v FROM accounts",
          "SELECT account_id AS v FROM transactions",
          "SELECT account_id AS v FROM account_balances",
          "SELECT account_id AS v FROM holdings",
          "SELECT account_id AS v FROM investment_flows",
          "SELECT account_id AS v FROM plaid_item_accounts",
          "SELECT account_id AS v FROM plaid_raw_accounts",
          "SELECT transaction_id AS v FROM plaid_raw_transactions",
        ].map(column),
      )
    )
      .flat()
      .filter((v) => v === `plaid:${key}` || v.startsWith(`plaid:${key}-`));
  const held = () => column("SELECT account_id AS v FROM plaid_held_accounts");

  const linkDeps = (over?: OverridableLedger) => ({
    api: config.api,
    db,
    items,
    now: NOW,
    timeZone: undefined,
    ...(over && { ledger: over }),
  });
  const claim = async (body: Confirmation) => {
    const item = await items.get("item-1");
    if (!item) throw new Error("no item");
    const claimed = await startHeldLink(linkDeps(), item, body);
    if (!claimed.ok) throw new Error(claimed.error);
  };

  return {
    gone,
    db,
    ledger,
    items,
    env,
    deps,
    sync,
    send,
    figures,
    column,
    everywhere,
    held,
    linkDeps,
    claim,
    listed,
    plaidBody: (path: string) => fake.seen.findLast((x) => x.path === path)?.body,
  };
};
