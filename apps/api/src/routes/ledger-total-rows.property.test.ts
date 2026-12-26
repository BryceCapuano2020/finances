import {
  addDays,
  filterTransactions,
  historyStart,
  listedRows,
  listTotal,
  rowsGiveTotal,
  rowTitle,
  type Snapshot,
  type Transaction,
  type TransactionQuery,
  todayIso,
  wantedCategoryIds,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction as txn } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

// The screen adds up its own rows when it holds every match. Whenever it would, the figure has to
// be the one `/transactions/total` gives. Rows, snapshot and total all come from the real routes.
const TODAY = todayIso(new Date(), undefined);
const LISTED_FROM = "2000-01-01";
const WORDS = ["Café", "cafeteria", "ÉTOILE", "Ange", "Orange Bar", "12 Mile", "ΟΔΟΣ", "shop"];
const CATEGORIES = [
  makeCategory({ id: "food", name: "Épicerie" }),
  makeCategory({ id: "books", name: "Books" }),
  makeCategory({ id: "pay", name: "Paycheck", kind: "income" }),
  makeCategory({ id: "move", name: "Transfer", kind: "transfer" }),
];

const random = (seed: number) => {
  let state = seed;
  const below = (max: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % max;
  };
  const pick = <T>(list: readonly T[]) => list[below(list.length)] as T;
  return { below, pick };
};

const household = async (seed: number, days: number) => {
  const { below, pick } = random(seed);
  const rows = Array.from({ length: 90 }, (_, i): Transaction => {
    const amount = 100 + below(20_000);
    return txn({
      id: `r${String(i).padStart(3, "0")}`,
      accountId: pick(["a1", "a2", "a3"]),
      date: addDays(TODAY, -1 - below(days)),
      amountCents: below(5) === 0 ? amount : -amount,
      merchant: `${pick(WORDS)} ${pick(WORDS)}`,
      rawDescription: `${pick(WORDS)}*${pick(WORDS)}`,
      notes: below(5) === 0 ? pick(WORDS) : "",
      categoryId: pick(["food", "books", "food", "pay", "move", null]),
      pending: below(12) === 0,
    });
  });
  const store = d1Ledger(testD1());
  await store.upsertAccounts([
    makeAccount(),
    // The same account from another source, so the two are one in a filter.
    makeAccount({ id: "a3", source: "plaid", externalId: "ext-a3" }),
    makeAccount({ id: "a2", externalId: "ext-a2", name: "Card", type: "credit" }),
  ]);
  await store.upsertCategories(CATEGORIES);
  await store.upsertTransactions(rows);
  const app = ledgerRoutes(() => store);
  const send = async <T>(path: string, method = "GET", body?: unknown): Promise<T> => {
    const res = await app.request(path, {
      method,
      ...(body
        ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } }
        : {}),
    });
    expect(res.status, `${method} ${path}`).toBeLessThan(300);
    return res.json() as Promise<T>;
  };
  const tag = await store.createTag("Trip");
  const spent = rows.filter((t) => t.amountCents < 0 && !t.pending);
  for (const row of spent.slice(0, 8)) {
    const first = Math.round(row.amountCents / 3);
    await send(`/transactions/${row.id}/split`, "PUT", {
      lines: [
        { categoryId: "food", amountCents: first },
        { categoryId: pick(["books", "move"]), amountCents: row.amountCents - first },
      ],
    });
  }
  for (const row of rows.filter(() => below(4) === 0))
    await send(`/transactions/${row.id}/tags`, "PUT", { tagIds: [tag.id] });
  for (const [i, row] of spent.slice(10, 14).entries()) {
    const back = { ...row, id: `in${i}`, accountId: "a2", amountCents: -row.amountCents };
    await store.upsertTransactions([{ ...back, categoryId: "move" }]);
    await send("/transfer-pairs", "POST", { outId: row.id, inId: back.id });
  }
  for (const [i, row] of spent.slice(16, 20).entries()) {
    const back = { ...row, id: `back${i}`, amountCents: Math.round(-row.amountCents / 2) };
    await store.upsertTransactions([{ ...back, categoryId: null }]);
    await app.request("/payback-links", {
      method: "POST",
      body: JSON.stringify({ chargeId: row.id, paybackId: back.id }),
    });
  }
  return { send, tagId: tag.id };
};

const filters = (tagId: string): TransactionQuery[] => [
  {},
  { categoryIds: ["food"] },
  { categoryIds: ["books", ""] },
  { exceptCategoryIds: ["food"] },
  { accountIds: ["a2"] },
  { exceptAccountIds: ["a2"] },
  { accountIds: ["a1", "a3"] },
  { accountIds: ["a3"] },
  { tagIds: [tagId] },
  { exceptTagIds: [tagId] },
  { direction: "in" },
  { direction: "out" },
  { minCents: 2_000, maxCents: 9_000 },
  { from: addDays(TODAY, -200) },
  { from: addDays(TODAY, -300), to: addDays(TODAY, -30) },
];

const paramsOf = (query: TransactionQuery) => {
  const p = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    const name = key.replace(/Ids$/, "Id").replace("exceptMerchants", "exceptMerchant");
    for (const one of [value].flat()) p.append(name, String(one));
  }
  return p;
};

describe("a total from the rows on screen", () => {
  for (const [seed, days] of [
    [7, 300],
    [41, 300],
    [2029, 900],
    [65, 900],
  ] as const)
    it(`equals the server's, household ${seed} over ${days} days`, async () => {
      const { send, tagId } = await household(seed, days);
      const { below, pick } = random(seed + 1);
      const snapshot = await send<Snapshot>(`/snapshot?from=${historyStart(TODAY)}&to=${TODAY}`);
      const titleOf = (t: Transaction) => rowTitle(t, "Sample Bank").title;
      let fromRows = 0;
      for (let i = 0; i < 150; i++) {
        const word = [...pick(WORDS)];
        const short = below(word.length + 1);
        const long = short + below(word.length - short + 1);
        const base = pick(filters(tagId));
        const textUpTo = (n: number) => (n ? { text: word.slice(0, n).join("") } : {});
        const held = { ...base, ...textUpTo(short) };
        const query = { ...base, ...textUpTo(long) };
        const list = paramsOf(held);
        if (!held.from) list.set("from", LISTED_FROM);
        if (!held.to) list.set("to", TODAY);
        list.set("limit", "500");
        const read = await send<Transaction[]>(`/transactions?${list}`);
        const rows = filterTransactions(listedRows(snapshot, read), query, snapshot.categories, {
          titleOf,
        });
        const { accounts } = snapshot;
        const listedFrom = LISTED_FROM;
        const shown = { held, query, rows, snapshot, today: TODAY, listedFrom, accounts };
        if (!rowsGiveTotal(shown)) continue;
        fromRows += 1;
        const grouped = below(2) === 0;
        const whole = below(2) === 0;
        const asked = paramsOf(query);
        if (grouped) asked.set("grouped", "1");
        if (!whole) asked.set("cents", "1");
        const local = listTotal(
          snapshot,
          rows,
          {
            categoryIds: wantedCategoryIds(query, snapshot.categories),
            direction: query.direction,
            grouped,
          },
          { whole },
        );
        expect(local, `${asked}`).toEqual(await send(`/transactions/total?${asked}`));
      }
      // Older years make the screen ask more often, so only short households must use the rows.
      expect(fromRows).toBeGreaterThan(days <= 300 ? 100 : 10);
    });
});
