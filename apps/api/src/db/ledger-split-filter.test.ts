import {
  filterTransactions,
  splitTransaction,
  type Transaction,
  type TransactionQuery,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const CATEGORIES = ["c1", "c2", "c3"];

const random = (seed: number) => () => {
  seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
  return seed / 4_294_967_296;
};

const seeded = async (seed: number) => {
  const next = random(seed);
  const pick = (n: number) => Math.floor(next() * n);
  const ledger = d1Ledger(testD1());
  await ledger.upsertAccounts([makeAccount()]);
  await ledger.upsertCategories(CATEGORIES.map((id) => makeCategory({ id, name: `Name ${id}` })));
  const rows = Array.from({ length: 14 }, (_, i) =>
    makeTransaction({
      id: `t${i}`,
      date: "2026-01-10",
      merchant: `Shop ${i}`,
      amountCents: -(200 + pick(40) * 50),
      categoryId: CATEGORIES[pick(3)] ?? null,
    }),
  );
  await ledger.upsertTransactions(rows);
  for (const row of rows.filter((_, i) => i % 2 === 0)) {
    const first = -(50 + pick(3) * 50);
    await ledger.run(splitTransaction, {
      id: row.id,
      account: row.accountId,
      lines: [
        { category_id: CATEGORIES[pick(3)], amount_cents: first },
        { category_id: CATEGORIES[pick(3)] },
      ],
    });
  }
  return { ledger, next, pick };
};

const parts = (t: Transaction) =>
  t.splits ?? [{ categoryId: t.categoryId ?? null, amountCents: t.amountCents }];

const byCategory = (all: Transaction[], ids: string[]) =>
  all.filter((t) => parts(t).some((p) => p.categoryId && ids.includes(p.categoryId)));

const byAmount = (all: Transaction[], min: number, max: number) =>
  all.filter((t) =>
    [t, ...(t.splits ?? [])].some(
      (p) => Math.abs(p.amountCents) >= min && Math.abs(p.amountCents) <= max,
    ),
  );

const everything = { from: "2026-01-01", to: "2026-01-31", limit: 100 };
const idsOf = (rows: Transaction[]) => rows.map((t) => t.id).sort();

describe("transaction filters on split rows", () => {
  it("match a split row by its own lines, never by its parent category", async () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { ledger, pick } = await seeded(seed);
      const all = await ledger.transactions(everything);
      expect(all.some((t) => t.splits)).toBe(true);
      for (let round = 0; round < 6; round++) {
        const ids = CATEGORIES.filter(() => pick(2) === 0);
        if (!ids.length) continue;
        const found = await ledger.transactions({ ...everything, categoryIds: ids });
        expect(idsOf(found)).toEqual(idsOf(byCategory(all, ids)));
      }
    }
  });

  it("match amounts against the whole row or a line, both bounds on the same one", async () => {
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      const { ledger, pick } = await seeded(seed);
      const all = await ledger.transactions(everything);
      for (let round = 0; round < 8; round++) {
        const min = pick(20) * 50;
        const max = min + pick(10) * 50;
        const found = await ledger.transactions({ ...everything, minCents: min, maxCents: max });
        expect(idsOf(found)).toEqual(idsOf(byAmount(all, min, max)));
        const low = await ledger.transactions({ ...everything, minCents: min });
        expect(idsOf(low)).toEqual(idsOf(byAmount(all, min, Number.POSITIVE_INFINITY)));
        const high = await ledger.transactions({ ...everything, maxCents: max });
        expect(idsOf(high)).toEqual(idsOf(byAmount(all, 0, max)));
      }
    }
  });

  it("find a split row by a line's category name or amount in text search", async () => {
    const { ledger } = await seeded(21);
    const all = await ledger.transactions(everything);
    const split = all.find((t) => t.splits);
    const line = split?.splits?.[0];
    const found = await ledger.transactions({ ...everything, text: `Name ${line?.categoryId}` });
    expect(found.map((t) => t.id)).toContain(split?.id);
    const cents = Math.abs(line?.amountCents ?? 0);
    const byText = await ledger.transactions({ ...everything, text: String(cents / 100) });
    expect(byText.map((t) => t.id)).toContain(split?.id);
  });

  it("leaves out what is excepted, exactly as the list in the app does", async () => {
    for (const seed of [31, 32, 33, 34, 35, 36]) {
      const { ledger, pick } = await seeded(seed);
      const tag = await ledger.createTag("Trip");
      for (let i = 0; i < 14; i += 3) await ledger.setTransactionTags(`t${i}`, [tag.id]);
      const all = await ledger.transactions(everything);
      const some = (from: string[]) => from.filter(() => pick(3) === 0);
      const categories = CATEGORIES.map((id) => makeCategory({ id, name: `Name ${id}` }));
      for (let round = 0; round < 10; round++) {
        const query: TransactionQuery = {
          exceptCategoryIds: some([...CATEGORIES, ""]),
          categoryIds: pick(3) === 0 ? some(CATEGORIES) : [],
          exceptAccountIds: pick(6) === 0 ? ["checking"] : [],
          exceptTagIds: pick(3) === 0 ? [tag.id] : [],
          merchants: pick(4) === 0 ? some(all.map((t) => String(t.merchant))) : [],
          exceptMerchants: some(all.map((t) => String(t.merchant))),
        };
        const found = await ledger.transactions({ ...everything, ...query });
        expect(idsOf(found)).toEqual(idsOf(filterTransactions(all, query, categories)));
      }
    }
  });

  it("takes a long list in one query", async () => {
    const { ledger } = await seeded(41);
    const many = Array.from({ length: 300 }, (_, i) => `gone-${i}`);
    const found = await ledger.transactions({
      ...everything,
      exceptCategoryIds: many,
      exceptAccountIds: many,
      exceptTagIds: many,
      exceptMerchants: many,
    });
    expect(found).toHaveLength(14);
  });
});
