import { filterTransactions, rowTitle } from "@finances/core";
import { expect, it } from "vitest";
import { makeCategory, makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";

const household = async () => {
  const f = await writeFixture();
  await f.ledger.upsertCategories([makeCategory({ id: "dine", name: "Restaurants" })]);
  const row = (id: string, merchant: string, rawDescription: string) =>
    makeTransaction({
      id,
      date: "2030-01-10",
      merchant,
      rawDescription,
      amountCents: -2_000,
      categoryId: "dine",
    });
  await f.ledger.upsertTransactions([
    row("venmo", "Venmo", "VENMO PAYMENT JORDAN SAMPLE"),
    row("zelle", "Zelle", "Zelle payment to Riley Example"),
    row("shop", "Corner Market", "CORNER MARKET 12"),
  ]);
  return f;
};

const value = (out: unknown) => ((out as any).value?.data ?? (out as any).value) as any;

const screenFinds = async (f: Awaited<ReturnType<typeof household>>, text: string) => {
  const all = await f.ledger.transactions({ limit: 100 });
  return filterTransactions(
    all,
    { text },
    (await f.ledger.snapshot("2030-01-01", "2030-02-01")).categories,
    {
      titleOf: (t) => rowTitle(t).title,
    },
  ).map((t) => t.id);
};

it.each(["jordan sample", "riley example", "corner market", "restaurants", "venmo"])(
  "finds for %s the rows the list's search finds",
  async (text) => {
    const f = await household();
    const found = value(await f.call("search_transactions", { text })).rows.map((r: any) => r.id);
    expect(found).toEqual(await screenFinds(f, text));
  },
);

it("selects the same rows for a change by text", async () => {
  const f = await household();
  const out = value(
    await f.call("update_transactions", {
      query: { text: "jordan sample" },
      set: { notes: "lunch" },
      dry_run: true,
    }),
  );
  expect(out.rows_changed).toBe(1);
});

it.each(["restaurants ", " jordan sample", "éating"])(
  "finds for %s what the list finds, padded or accented",
  async (text) => {
    const f = await household();
    await f.ledger.upsertCategories([makeCategory({ id: "out", name: "Éating Out" })]);
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "out1", date: "2030-01-11", merchant: "Diner", categoryId: "out" }),
    ]);
    const found = value(await f.call("search_transactions", { text })).rows.map((r: any) => r.id);
    const screen = await screenFinds(f, text);
    expect(screen).not.toEqual([]);
    expect(found).toEqual(screen);
  },
);

it.each([" ", "   "])("selects no row for a change by blank text '%s'", async (text) => {
  const f = await household();
  const out = await f.call("update_transactions", {
    query: { text },
    set: { notes: "lunch" },
    dry_run: true,
  });
  expect(out).toMatchObject({ ok: false, error: { code: "not_found" } });
});
