import { d1Ledger, type OverridableLedger } from "../../src/db/ledger.ts";
import { plaidConfig } from "../../src/sources/plaid/client.ts";
import { plaidItems } from "../../src/sources/plaid/items.ts";
import { plaidRoutes } from "../../src/sources/plaid/routes.ts";
import { syncNow } from "../../src/sources/plaid/sync-now.ts";
import { makeAccount, makeCategory, makeTransaction } from "../builders.ts";
import { testD1 } from "../d1.ts";
import { executionCtx, fakePlaid, plaidEnv } from "./fake.ts";

export const NOW = new Date("2030-05-20T12:00:00Z");
export const CARD = "plaid:acc_card";

interface Purchase {
  key: string;
  date: string;
  cents: number;
  ingotName: string;
  bankName: string;
  bankDate: string | null;
  authorized?: boolean;
}

const day = (month: string, d: number) => `2030-${month}-${String(d).padStart(2, "0")}`;
const plusDays = (date: string, n: number) => {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + n);
  return at.toISOString().slice(0, 10);
};

const groupA: Purchase[] = Array.from({ length: 12 }, (_, i) => ({
  key: `a${i}`,
  date: day("03", 20 + i),
  cents: -(1_000 + i * 13),
  ingotName: `Orchard ${i}`,
  bankName: `TXN ${900 + i}`,
  bankDate: day("03", 20 + i),
  authorized: true,
}));
const groupB: Purchase[] = Array.from({ length: 8 }, (_, i) => ({
  key: `b${i}`,
  date: day("04", 1 + i),
  cents: -(2_000 + i * 17),
  ingotName: `Willow ${i}`,
  bankName: `TXN ${800 + i}`,
  bankDate: plusDays(day("04", 1 + i), (i % 4) + 1),
}));
const groupC: Purchase[] = Array.from({ length: 3 }, (_, i) => ({
  key: `c${i}`,
  date: day("04", 12 + i),
  cents: -(3_000 + i * 100),
  ingotName: "Lantern Cafe",
  bankName: "LANTERN CAFE 22",
  bankDate: day("04", 13 + i),
  authorized: true,
}));
const groupD: Purchase[] = [
  { key: "d0", date: "2030-03-25", bankDate: "2030-03-26" },
  { key: "d1", date: "2030-03-26", bankDate: "2030-03-27" },
].map((p, i) => ({
  ...p,
  cents: -550,
  ingotName: "Fennel Coffee",
  bankName: `BREW ${i}`,
  authorized: true,
}));
const groupG: Purchase = {
  key: "g0",
  date: "2030-04-20",
  cents: 45_000,
  ingotName: "Card Payment",
  bankName: "AUTOPAY 77",
  bankDate: "2030-04-22",
  authorized: true,
};

const PAIRED = [...groupA, ...groupB, ...groupC, ...groupD, groupG];
export const BANK_ONLY = { id: "plaid:tx_bank_only", date: "2030-04-10", cents: -1_234 };
export const INGOT_ONLY = { id: "monarch:ingot_only", date: "2030-04-11", cents: -800 };
const OLDER = Array.from({ length: 5 }, (_, i) => ({
  id: `monarch:older${i}`,
  date: day("03", 1 + i),
  cents: -(400 + i * 11),
}));
const NEWER = Array.from({ length: 4 }, (_, i) => ({
  id: `tx_new${i}`,
  date: day("05", 10 + i * 2),
  cents: -(5_000 + i * 19),
  pending: i === 3,
}));

const bank = (id: string) => `plaid:tx_${id}`;
const ingot = (key: string) => `monarch:${key}`;

const monthSum = (rows: { date: string; cents: number }[]) => {
  const sums: Record<string, number> = {};
  for (const r of rows) sums[r.date.slice(0, 7)] = (sums[r.date.slice(0, 7)] ?? 0) + r.cents;
  return sums;
};

export const expectedRowSumCents = monthSum([
  ...PAIRED.map((p) => ({ date: p.bankDate ?? p.date, cents: p.cents })),
  BANK_ONLY,
  INGOT_ONLY,
  ...OLDER,
  ...NEWER,
]);

export const expectedNetWorthCents = 100_000 - 50_000;

export const overlapWorld = async () => {
  const db = testD1();
  const ledger = d1Ledger(db, () => NOW.toISOString());
  await ledger.upsertCategories([
    makeCategory({ id: "food", name: "Food" }),
    makeCategory({ id: "fun", name: "Fun" }),
  ]);
  await ledger.upsertAccounts([
    makeAccount({
      id: "monarch:card",
      externalId: "card",
      name: "Juniper Card ...4417",
      institution: "Juniper Bank",
      type: "credit",
      subtype: "credit_card",
      balanceCents: -50_000,
    }),
    makeAccount({ id: "monarch:chk", externalId: "chk", name: "Juniper Checking ...9001" }),
  ]);
  const ingotRow = (p: Purchase) =>
    makeTransaction({
      id: ingot(p.key),
      accountId: "monarch:card",
      date: p.date,
      amountCents: p.cents,
      merchant: p.ingotName,
      rawDescription: p.ingotName.toUpperCase(),
      categoryId: "food",
    });
  await ledger.upsertTransactions([
    ...PAIRED.map(ingotRow),
    makeTransaction({
      id: INGOT_ONLY.id,
      accountId: "monarch:card",
      date: INGOT_ONLY.date,
      amountCents: INGOT_ONLY.cents,
      merchant: "Cash Tip",
      categoryId: null,
    }),
    ...OLDER.map((o) =>
      makeTransaction({
        id: o.id,
        accountId: "monarch:card",
        date: o.date,
        amountCents: o.cents,
        merchant: "Early Shop",
        categoryId: null,
      }),
    ),
    makeTransaction({
      id: "monarch:chk_out",
      accountId: "monarch:chk",
      date: groupG.date,
      amountCents: -groupG.cents,
      merchant: "Card Payment",
      categoryId: null,
    }),
    makeTransaction({
      id: "monarch:chk_in",
      accountId: "monarch:chk",
      date: "2030-04-02",
      amountCents: 1_000,
      merchant: "Friend Paid Back",
      categoryId: null,
    }),
  ]);
  await ledger.setOverride(ingot("a0"), { categoryId: "fun" });
  await ledger.setOverride(ingot("a1"), { notes: "shared dinner" });
  await ledger.setOverride(ingot("b1"), { reviewed: true });
  await db.batch([
    db.prepare("INSERT INTO tags (id, name) VALUES ('t1', 'trip')"),
    db
      .prepare("INSERT INTO transaction_tags (transaction_id, tag_id) VALUES (?, 't1')")
      .bind(ingot("b0")),
    db.prepare("INSERT INTO transaction_splits (transaction_id, lines_json) VALUES (?, ?)").bind(
      ingot("b2"),
      JSON.stringify([
        { category_id: "food", amount_cents: -1_000 },
        { category_id: "fun", amount_cents: (groupB[2]?.cents ?? 0) + 1_000 },
      ]),
    ),
    db
      .prepare(
        "INSERT INTO payback_links (id, charge_id, payback_id, confirmed) VALUES ('pb1', ?, 'monarch:chk_in', 1)",
      )
      .bind(ingot("a3")),
    db
      .prepare(
        "INSERT INTO transfer_pairs (id, out_id, in_id, confirmed) VALUES ('tp1', 'monarch:chk_out', ?, 1)",
      )
      .bind(ingot("g0")),
  ]);
  const plaidRow = (id: string, cents: number, date: string, name: string, over: object = {}) => ({
    transaction_id: id,
    account_id: "acc_card",
    amount: -cents / 100,
    date,
    name,
    merchant_name: name,
    pending: false,
    ...over,
  });
  const page = {
    added: [
      ...PAIRED.map((p) =>
        plaidRow(`tx_${p.key}`, p.cents, p.bankDate as string, p.bankName, {
          authorized_date: p.authorized ? p.bankDate : null,
        }),
      ),
      plaidRow("tx_bank_only", BANK_ONLY.cents, BANK_ONLY.date, "SOLO VENDOR 5"),
      ...NEWER.map((n) =>
        plaidRow(n.id, n.cents, n.date, `NEWSHOP ${n.id}`, { pending: n.pending }),
      ),
    ],
    modified: [],
    removed: [],
    next_cursor: "c1",
    has_more: false,
    transactions_update_status: "HISTORICAL_UPDATE_COMPLETE",
  };
  const fake = fakePlaid({
    "/accounts/get": {
      item: { item_id: "item-1", institution_id: "ins_j", institution_name: "Juniper Bank" },
      accounts: [
        {
          account_id: "acc_card",
          name: "Juniper Card",
          mask: "4417",
          type: "credit",
          subtype: "credit card",
          balances: { current: 500, available: 500, limit: 1000 },
        },
      ],
    },
    "/item/get": { item: { item_id: "item-1", products: ["transactions"] } },
    "/transactions/sync": (body: Record<string, unknown>) =>
      body.cursor ? { ...page, added: [] } : page,
  });
  const env = plaidEnv(db);
  const exec = executionCtx();
  const routes = plaidRoutes({ fetch: fake.fetchFn, now: () => NOW });
  const send = async (path: string, body?: unknown) => {
    const res = await routes.request(
      path,
      body === undefined
        ? { method: "GET" }
        : {
            method: "POST",
            body: JSON.stringify(body),
            headers: { "content-type": "application/json" },
          },
      env,
      exec.ctx,
    );
    await exec.done();
    return res;
  };
  await send("/exchange", { public_token: "p", institution_name: "Juniper Bank" });
  const config = await plaidConfig(env, { fetch: fake.fetchFn });
  if (!config) throw new Error("no config");
  const items = plaidItems(db, config.vault);
  const deps = (over: Partial<{ ledger: OverridableLedger }> = {}) => ({
    api: config.api,
    db,
    items,
    now: NOW,
    timeZone: undefined,
    ...over,
  });
  const confirmBody = async () => {
    const preview = (await (await send("/items/item-1/preview")).json()) as {
      accounts: { adopted: { likely: { plaid_id: string }[] } }[];
    };
    return {
      matches: { [CARD]: "monarch:card" },
      likelyAccepted: preview.accounts.flatMap((a) => a.adopted.likely.map((p) => p.plaid_id)),
    };
  };
  const confirm = async () => send("/items/item-1/confirm", await confirmBody());
  const syncOnce = () => syncNow(env, { fetch: fake.fetchFn, now: () => NOW }, items, "item-1");
  const snapshot = () => ledger.snapshot("2030-01-01", "2030-05-20");
  return {
    db,
    send,
    deps,
    items,
    syncOnce,
    snapshot,
    confirm,
    confirmBody,
    bankId: bank,
    ingotId: ingot,
  };
};
