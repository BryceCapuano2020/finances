import {
  addDays,
  filterTransactions,
  listedRows,
  listTotal,
  rowTitle,
  type Transaction,
  todayIso,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction as txn } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const WORDS = [
  "Café",
  "ÉTOILE",
  "Zoë",
  "ÅNGSTRÖM",
  "łódź",
  "ŁÓDŹ",
  "Straße",
  "İzmir",
  "ΑΓΟΡΆ",
  "οδός",
  "ΟΔΟΣ",
  "Пекарня",
  "МОЛОКО",
  "Հացատուն",
  "ԲԱՆԿ",
  "𐐔𐐯𐑅",
  "東京",
  "plain",
  "SHOP",
  "100%_off",
];
const CATEGORIES = [
  makeCategory({ id: "c1", name: "Épicerie" }),
  makeCategory({ id: "c2", name: "КНИГИ" }),
];
const TODAY = todayIso(new Date(), undefined);

const household = (seed: number) => {
  let state = seed;
  const below = (max: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % max;
  };
  const words = () =>
    Array.from({ length: 1 + below(3) }, () => WORDS[below(WORDS.length)]).join(" ");
  const rows = Array.from(
    { length: 120 },
    (_, i): Transaction =>
      txn({
        id: `r${String(i).padStart(3, "0")}`,
        date: addDays(TODAY, -below(900)),
        amountCents: -(100 + below(9000)),
        merchant: words(),
        rawDescription: `${words()}*${words()}`,
        notes: below(4) === 0 ? words() : "",
        categoryId: `c${1 + below(2)}`,
      }),
  );
  const needle = () => {
    const word = WORDS[below(WORDS.length)] as string;
    const start = below(Math.max(1, word.length - 2));
    const part = [...word].slice(start, start + 2 + below(6)).join("");
    return [part, part.toUpperCase(), part.toLowerCase()][below(3)] as string;
  };
  return { rows, needle };
};

const setup = async (rows: Transaction[]) => {
  const store = d1Ledger(testD1());
  await store.upsertAccounts([makeAccount()]);
  await store.upsertCategories(CATEGORIES);
  await store.upsertTransactions(rows);
  const app = ledgerRoutes(() => store);
  const get = async <T>(path: string, params: Record<string, string>): Promise<T> => {
    const res = await app.request(`${path}?${new URLSearchParams(params)}`);
    expect(res.status, JSON.stringify(params)).toBe(200);
    return res.json() as Promise<T>;
  };
  const listed = async (params: Record<string, string>) => {
    const found: Transaction[] = [];
    let page: Transaction[];
    do {
      const last = found.at(-1);
      page = await get<Transaction[]>("/transactions", {
        ...params,
        limit: "25",
        ...(last ? { before: `${last.date}|${last.id}` } : {}),
      });
      found.push(...page);
    } while (page.length === 25);
    return found;
  };
  return { store, get, listed };
};

const onScreen = async (store: ReturnType<typeof d1Ledger>, text: string) => {
  const every = await store.transactions({});
  const books = await store.snapshot(addDays(TODAY, -1000), TODAY);
  const rows = filterTransactions(listedRows(books, every), { text }, books.categories, {
    titleOf: (t) => rowTitle(t, "Sample Bank").title,
  });
  return { books, rows };
};

describe("a search and its total", () => {
  for (const seed of [7, 41, 2029])
    it(`list and total the rows the screen's filter keeps, household ${seed}`, async () => {
      const { rows, needle } = household(seed);
      const { store, get, listed } = await setup(rows);
      for (let i = 0; i < 40; i++) {
        const text = needle();
        const expected = await onScreen(store, text);
        const ids = expected.rows.map((t) => t.id);
        expect(
          (await listed({ text })).map((t) => t.id),
          text,
        ).toEqual(ids);
        expect(await get("/transactions/total", { text, cents: "1" }), text).toEqual(
          listTotal(expected.books, expected.rows, {}, { whole: false }),
        );
      }
    });

  it("folds accented letters", async () => {
    const { get, listed } = await setup([
      txn({ id: "a", merchant: "CAFÉ ÉTOILE", amountCents: -500 }),
      txn({ id: "b", merchant: "Café Deux", amountCents: -700 }),
    ]);
    expect(await listed({ text: "café" })).toHaveLength(2);
    expect(await get("/transactions/total", { text: "café" })).toEqual({
      label: "spent",
      cents: 1200,
    });
  });
});

describe("the Greek sigma", () => {
  it("matches inside a word however it is written", async () => {
    const { get, listed } = await setup([
      txn({ id: "a", merchant: "ΟΔΟΣΤΡΩΜΑ", rawDescription: "z", amountCents: -500 }),
      txn({ id: "b", merchant: "x", counterparty: "οδοστρωμα", rawDescription: "z" }),
      txn({ id: "c", merchant: "Οδός Οδος", rawDescription: "z", amountCents: -700 }),
    ]);
    expect(await listed({ text: "ΟΔΟΣ" })).toHaveLength(3);
    expect(await listed({ text: "οδος" })).toHaveLength(3);
    expect(await get("/transactions/total", { text: "ΟΔΟΣ" })).not.toBeNull();
  });
});

describe("a filter with one open date", () => {
  const rows = [-40, -20, 0, 1].map((days) =>
    txn({ id: `d${days + 40}`, date: addDays(TODAY, days), amountCents: -100 * (50 + days) }),
  );
  const ids = (found: Transaction[]) => found.map((t) => t.id).sort();

  it("totals from a date through today, as the list does", async () => {
    const { get, listed } = await setup(rows);
    const from = addDays(TODAY, -20);
    expect(ids(await listed({ from, to: TODAY }))).toEqual(["d20", "d40"]);
    expect(await get("/transactions/total", { from })).toEqual({ label: "spent", cents: 8000 });
    expect(await get("/transactions/total", { from: addDays(TODAY, 1) })).toBeNull();
  });

  it("totals up to a date from the first row", async () => {
    const { get, listed } = await setup(rows);
    const to = addDays(TODAY, -20);
    expect(ids(await listed({ to }))).toEqual(["d0", "d20"]);
    expect(await get("/transactions/total", { to })).toEqual({ label: "spent", cents: 4000 });
  });
});
