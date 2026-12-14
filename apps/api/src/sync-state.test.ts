import { expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../test/builders.ts";
import { testD1 } from "../test/d1.ts";
import { d1Ledger } from "./db/ledger.ts";
import { runSync } from "./sync.ts";

const TODAY = "2030-11-10";

const setup = async () => {
  const db = testD1();
  const ledger = d1Ledger(db);
  await ledger.upsertAccounts([makeAccount()]);
  await ledger.upsertCategories([makeCategory()]);
  return { db, ledger };
};

const listed = (ledger: ReturnType<typeof d1Ledger>) =>
  ledger.transactions({ from: "2030-01-01", to: "2030-12-31", limit: 50 });

it("returns a big refund to review even when the user already reviewed it", async () => {
  const { ledger } = await setup();
  await ledger.upsertTransactions([
    makeTransaction({ id: "spend", date: "2030-11-02", amountCents: -5_000, reviewed: true }),
    makeTransaction({ id: "refund", date: "2030-11-03", amountCents: 20_000, reviewed: true }),
  ]);
  await ledger.setOverride("refund", { reviewed: true });
  await runSync(ledger, [], TODAY);
  const rows = await listed(ledger);
  expect(rows.find((t) => t.id === "refund")?.reviewed).toBe(false);
  expect(rows.find((t) => t.id === "spend")?.reviewed).toBe(true);
});

it("recategorizes from a stale snapshot without rewriting amount, date or pending", async () => {
  const { db, ledger } = await setup();
  await ledger.upsertTransactions([
    makeTransaction({ id: "t1", date: "2030-11-01", amountCents: -1_000, categoryId: null }),
    makeTransaction({ id: "gone", date: "2030-11-01", amountCents: -2_000, pending: true }),
  ]);
  const stale = ledger.snapshot.bind(ledger);
  const racing = {
    ...ledger,
    snapshot: async (from: string, to: string) => {
      const before = await stale(from, to);
      await db
        .prepare(
          "UPDATE transactions SET amount_cents = -1500, date = '2030-10-01', pending = 0 WHERE id = 't1'",
        )
        .run();
      await db.prepare("DELETE FROM transactions WHERE id = 'gone'").run();
      return before;
    },
  };
  await runSync(racing, [], TODAY, undefined, (snapshot) =>
    snapshot.transactions.map((t) => ({ ...t, categoryId: "c1", merchant: "Renamed" })),
  );
  const row = await db
    .prepare("SELECT amount_cents, date, pending, category_id, merchant FROM transactions")
    .all();
  expect(row.results).toEqual([
    {
      amount_cents: -1500,
      date: "2030-10-01",
      pending: 0,
      category_id: "c1",
      merchant: "Renamed",
    },
  ]);
});

it("saves rule tags and hides without touching a user's own spending choice", async () => {
  const { db, ledger } = await setup();
  await ledger.upsertTransactions([
    makeTransaction({ id: "t1", date: "2030-11-01" }),
    makeTransaction({ id: "t2", date: "2030-11-02" }),
  ]);
  await db.prepare("INSERT INTO tags (id, name) VALUES ('trip', 'trip')").run();
  await ledger.setOverride("t2", { countAsSpending: true });
  await runSync(ledger, [], TODAY, undefined, (snapshot) =>
    snapshot.transactions.map((t) => ({
      ...t,
      tagIds: ["trip"],
      ...(t.id === "t1" ? { countAsSpending: false } : { countAsSpending: true }),
    })),
  );
  const rows = await listed(ledger);
  const byId = (id: string) => rows.find((t) => t.id === id);
  expect(byId("t1")).toMatchObject({ tagIds: ["trip"], countAsSpending: false });
  expect(byId("t2")).toMatchObject({ tagIds: ["trip"], countAsSpending: true });
});

it("logs the categorization after a sync as an All rules batch that can be undone", async () => {
  const { db, ledger } = await setup();
  await ledger.upsertTransactions([
    makeTransaction({ id: "t1", date: "2030-11-01", categoryId: null }),
  ]);
  await runSync(ledger, [], TODAY, undefined, (snapshot) =>
    snapshot.transactions.map((t) => ({ ...t, categoryId: "c1" })),
  );
  const [batch] = (await ledger.changes(null, 5)).batches;
  expect(batch?.actor).toEqual({ kind: "rule", ruleId: "all", name: "All rules" });
  expect(batch?.rows).toContainEqual(
    expect.objectContaining({ entityId: "t1", field: "category_id", after: "c1" }),
  );
  await ledger.undoChange(batch?.id ?? "", false);
  const row = await db.prepare("SELECT category_id FROM transactions WHERE id = 't1'").first();
  expect(row).toEqual({ category_id: null });
});
