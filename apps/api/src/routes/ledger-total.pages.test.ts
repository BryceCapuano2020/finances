import {
  categoryGroupsView,
  categoryPace,
  merchantSpentCents,
  neverPostedIds,
  personSummary,
  pinUnposted,
} from "@finances/core";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const TODAY = "2030-02-25";
const MONTH = "2030-02";
const PERSON = "Riley Example";
const RANGE = `from=${MONTH}-01&to=${MONTH}-28`;

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
});
afterAll(() => {
  vi.useRealTimers();
});

const categories = [
  makeCategory({ id: "food", name: "Food" }),
  makeCategory({ id: "home", name: "Home" }),
  makeCategory({ id: "moves", name: "Moves", kind: "transfer" }),
];

const day = fc.integer({ min: 1, max: 25 }).map((d) => `${MONTH}-${String(d).padStart(2, "0")}`);
const cents = fc.integer({ min: 101, max: 99_999 });

const row = (filed: fc.Arbitrary<string | null>, merchants: fc.Arbitrary<string>) =>
  fc.record({
    merchant: merchants,
    date: day,
    size: cents,
    moneyIn: fc.boolean(),
    pending: fc.boolean(),
    category: filed,
    split: fc.option(
      fc.record({ first: filed, second: filed, share: fc.integer({ min: 1, max: 100 }) }),
    ),
  });

const shop = row(
  fc.constantFrom("food", "home", "moves", null),
  fc.constantFrom("Kiosk", "Bakery"),
);
const friend = row(fc.constantFrom("food", "home"), fc.constant("Venmo"));

type Made = typeof shop extends fc.Arbitrary<infer T> ? T : never;

const household = async (made: Made[]) => {
  const store = d1Ledger(testD1());
  await store.upsertAccounts([makeAccount({ source: "plaid" })]);
  await store.upsertCategories(categories);
  const idOf = (i: number) => `monarch:t${i}`;
  await store.upsertTransactions([
    ...[`${MONTH}-01`, TODAY].map((date) =>
      makeTransaction({ id: `plaid:${date}`, date, amountCents: -100, categoryId: "moves" }),
    ),
    ...made.map((m, i) =>
      makeTransaction({
        id: idOf(i),
        date: m.date,
        amountCents: m.moneyIn ? m.size : -m.size,
        merchant: m.merchant,
        categoryId: m.category,
        pending: m.pending,
        ...(m.merchant === "Venmo" ? { rawDescription: `VENMO PAYMENT ${PERSON}` } : {}),
      }),
    ),
  ]);
  const app = ledgerRoutes(() => store);
  for (const [i, m] of made.entries()) {
    if (!m.split) continue;
    const sign = m.moneyIn ? 1 : -1;
    const first = Math.max(1, Math.floor((m.size * m.split.share) / 101));
    const res = await app.request(`/transactions/${idOf(i)}/split`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        lines: [
          { categoryId: m.split.first, amountCents: sign * first },
          { categoryId: m.split.second, amountCents: sign * (m.size - first) },
        ],
      }),
    });
    expect(res.status).toBe(200);
  }
  const books = pinUnposted(await store.snapshot(`${MONTH}-01`, TODAY));
  const total = async (query: string): Promise<number> => {
    const res = await app.request(`/transactions/total?cents=1&${query}`);
    expect(res.status).toBe(200);
    return (((await res.json()) as { cents: number } | null)?.cents ?? 0) + 0;
  };
  return { books, total };
};

const RUNS = { numRuns: 60 };

describe("the total of a list against the pages, from the query on", () => {
  it("leaves a charge that never posted out, as the category page does", async () => {
    const charge = { merchant: "Kiosk", moneyIn: false, category: "food", split: null };
    const { books, total } = await household([
      { ...charge, date: `${MONTH}-05`, size: 700, pending: true },
      { ...charge, date: `${MONTH}-06`, size: 250, pending: false },
    ]);
    expect([...neverPostedIds(books)]).toEqual(["monarch:t0"]);
    expect(categoryPace(books, "food", MONTH, TODAY).spentCents).toBe(250);
    expect(await total(`${RANGE}&categoryId=food`)).toBe(250);
    expect(await total(`${RANGE}&categoryId=food&grouped=1`)).toBe(250);
  });

  it("gives each category page's figure, grouped or by day", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(shop, { minLength: 1, maxLength: 8 }), async (made) => {
        const { books, total } = await household(made);
        for (const id of ["food", "home"]) {
          const page = categoryPace(books, id, MONTH, TODAY).spentCents + 0;
          expect(await total(`${RANGE}&categoryId=${id}`)).toBe(page);
          expect(await total(`${RANGE}&categoryId=${id}&grouped=1`)).toBe(page);
        }
      }),
      RUNS,
    );
  });

  it("gives the headings' sum when grouped with no category filter", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(shop, { minLength: 1, maxLength: 8 }), async (made) => {
        fc.pre(made.some((m) => !m.moneyIn));
        const { books, total } = await household(made);
        const headings = categoryGroupsView(books, books.transactions, { whole: false })
          .filter((g) => g.section === "spending" || g.section === "uncategorized")
          .reduce((sum, g) => sum + g.cents, 0);
        expect(await total(`${RANGE}&grouped=1`)).toBe(headings + 0);
      }),
      RUNS,
    );
  });

  it("gives each merchant page's figure", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(shop, { minLength: 1, maxLength: 8 }), async (made) => {
        fc.pre(made.every((m) => !m.moneyIn));
        const { books, total } = await household(made);
        for (const name of ["Kiosk", "Bakery"])
          expect(await total(`${RANGE}&text=${name}`)).toBe(
            merchantSpentCents(books, name, TODAY) + 0,
          );
      }),
      RUNS,
    );
  });

  it("gives the person page's figures where every row is filed", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(friend, { minLength: 1, maxLength: 8 }), async (made) => {
        const { books, total } = await household(made);
        const page = personSummary(books, PERSON, TODAY);
        const text = `${RANGE}&text=${encodeURIComponent(PERSON)}`;
        expect(await total(`${text}&direction=in`)).toBe(-page.inCents + 0);
        expect(await total(`${text}&direction=out`)).toBe(page.outCents + 0);
        if (made.some((m) => !m.moneyIn)) expect(await total(text)).toBe(page.netCents + 0);
      }),
      RUNS,
    );
  });
});
