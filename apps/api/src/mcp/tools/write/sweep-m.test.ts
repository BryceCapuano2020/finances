import { describe, expect, it } from "vitest";
import { makeAccount, makeTransaction } from "../../../../test/builders.ts";
import { type WriteFixture, writeFixture } from "../../../../test/mcp/write-fixture.ts";
import type { WriteResult } from "../../contract.ts";

const must = async (f: WriteFixture, name: string, args: Record<string, unknown>) => {
  const outcome = await f.call(name, args);
  if (!outcome.ok) throw new Error(`${outcome.error.code}: ${outcome.error.message}`);
  return outcome.value as WriteResult;
};

const criteriaOf = async (f: WriteFixture, id: string) =>
  (await f.ledger.rules()).find((r) => r.id === id)?.criteria;

describe("save_rule account_ids", () => {
  const rule = (accountIds: string[]) => ({
    criteria: { merchant: { op: "contains", value: "Cafe" }, account_ids: accountIds },
    actions: { set_category_id: "Household" },
  });

  it("resolves an account name to its id", async () => {
    const f = await writeFixture();
    const done = await must(f, "save_rule", rule(["Cash Box"]));
    const saved = (await f.ledger.rules()).find((r) => r.criteria.merchant?.value === "Cafe");
    expect(saved?.criteria.accountIds).toEqual(["a3"]);
    expect(done.rows_changed).toBeGreaterThan(0);
  });

  it("refuses an unknown account with the closest names", async () => {
    const f = await writeFixture();
    expect(await f.call("save_rule", rule(["nope"]))).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await criteriaOf(f, "none")).toBeUndefined();
  });
});

describe("update and delete by query across merged accounts", () => {
  const seed = async (f: WriteFixture) => {
    await f.ledger.upsertAccounts([
      makeAccount({
        id: "m1",
        source: "monarch",
        externalId: "m1",
        name: "Chase Sapphire",
        mask: "4242",
      }),
      makeAccount({
        id: "m2",
        source: "plaid",
        externalId: "m2",
        name: "Chase Sapphire 4242",
        mask: "4242",
      }),
    ]);
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "x1", accountId: "m1", date: "2030-01-20", merchant: "Alpha" }),
      makeTransaction({ id: "x2", accountId: "m2", date: "2030-01-21", merchant: "Beta" }),
    ]);
  };
  const query = { account: ["Chase Sapphire"] };

  it("update by query touches the rows search returns", async () => {
    const f = await writeFixture();
    await seed(f);
    const found = await must(f, "search_transactions", query);
    const rows = (found as unknown as { rows: { id: string }[] }).rows.map((r) => r.id).sort();
    expect(rows).toEqual(["x1", "x2"]);
    const dry = await must(f, "update_transactions", {
      query,
      set: { reviewed: true },
      dry_run: true,
    });
    expect(dry.rows_changed).toBe(2);
  });

  it("delete by query counts the rows search returns", async () => {
    const f = await writeFixture();
    await seed(f);
    const dry = await must(f, "delete_transactions", { query, dry_run: true });
    expect(dry.rows_changed).toBe(2);
  });
});

describe("undo_change preview of a session", () => {
  const edit = (id: string, notes: string) => ({ ids: [id], set: { notes } });

  it("matches what applying does when a session undoes part of itself", async () => {
    const f = await writeFixture();
    const first = await must(f, "update_transactions", edit("t1", "a"));
    await must(f, "update_transactions", edit("t2", "b"));
    await must(f, "undo_change", { change_id: first.change_id });
    const dry = await must(f, "undo_change", { session_id: "session-1", dry_run: true });
    const applied = await must(f, "undo_change", { session_id: "session-1" });
    expect(dry.rows_changed).toBe(applied.rows_changed);
    expect(dry.rows_changed).toBe(1);
  });
});

describe("merge_categories preview", () => {
  it("lists split lines, plan lines and rules it moves", async () => {
    const f = await writeFixture();
    await f.ledger.setBudgetLine("2030-01", "c2", 5_000);
    await must(f, "save_rule", {
      criteria: { merchant: { op: "contains", value: "Cafe" } },
      actions: { set_category_id: "Household" },
    });
    await f.db
      .prepare("INSERT INTO transaction_splits (transaction_id, lines_json) VALUES ('t2', ?)")
      .bind(
        JSON.stringify([
          { categoryId: "c2", amountCents: -500 },
          { categoryId: "c1", amountCents: -500 },
        ]),
      )
      .run();
    const dry = await must(f, "merge_categories", {
      from: "Household",
      into: "Groceries",
      dry_run: true,
    });
    const entities = dry.rows.map((r) => `${r.entity}:${r.entity_id}`);
    expect(entities).toEqual(expect.arrayContaining(["transaction:t2", "budget_line:2030-01|c2"]));
    expect(entities.some((e) => e.startsWith("rule:"))).toBe(true);
    await must(f, "merge_categories", { from: "Household", into: "Groceries" });
    const lines = await f.db
      .prepare("SELECT lines_json FROM transaction_splits WHERE transaction_id = 't2'")
      .first<{ lines_json: string }>();
    expect(
      JSON.parse(lines?.lines_json ?? "[]").map((l: { categoryId: string }) => l.categoryId),
    ).toEqual(["c1", "c1"]);
  });
});
