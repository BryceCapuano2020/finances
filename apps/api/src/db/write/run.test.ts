import {
  type Command,
  recategorizeTransactions,
  updateTransaction,
  updateTransactions,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { changeFixture } from "../../../test/changes/fixture.ts";

const loggedRows = async (ledger: Awaited<ReturnType<typeof changeFixture>>["ledger"]) =>
  (await ledger.changes(null, 1)).batches[0]?.rows.map(({ label, date, amountCents, ...r }) => r);

describe("commandRunner", () => {
  it("logs exactly the rows its dry run previews", async () => {
    const { ledger } = await changeFixture();
    const input = { id: "t1", set: { categoryId: "c2", notes: "split" } };
    const preview = await ledger.run(updateTransaction, input, { dryRun: true });
    expect((await ledger.changes(null, 1)).batches).toEqual([]);
    const applied = await ledger.run(updateTransaction, input);
    const rows = preview.ok ? preview.plan.preview : null;
    expect(applied.ok && applied.plan.preview).toEqual(rows);
    expect(await loggedRows(ledger)).toEqual(rows);
  });

  it.each([
    [
      "update_transactions",
      updateTransactions,
      { ids: ["t1", "t2", "t3"], set: { notes: "bulk" } },
    ],
    [
      "recategorize_transactions",
      recategorizeTransactions,
      [
        { id: "t1", categoryId: "c2", merchant: "Corner Mkt", tagIds: ["g0"] },
        { id: "t2", categoryId: "c1", merchant: "Corner Market", countAsSpending: false },
      ],
    ],
  ] as const)("logs exactly the rows the %s dry run previews", async (_, command, input) => {
    const { db, ledger } = await changeFixture();
    await db.prepare("INSERT INTO tags (id, name) VALUES ('g0', 'Trip')").run();
    const preview = await ledger.run(command as Command<unknown>, input, { dryRun: true });
    expect((await ledger.changes(null, 1)).batches).toEqual([]);
    await ledger.run(command as Command<unknown>, input);
    expect(await loggedRows(ledger)).toEqual(preview.ok ? preview.plan.preview : null);
  });

  it("records the actor it is given", async () => {
    const { ledger, latest } = await changeFixture();
    const actor = { kind: "agent", clientId: "cli", name: "Agent" } as const;
    await ledger.run(updateTransaction, { id: "t1", set: { reviewed: true } }, { actor });
    expect((await latest())?.actor).toEqual(actor);
  });

  it("reports bad input and missing rows without writing", async () => {
    const { ledger } = await changeFixture();
    expect(
      await ledger.run(updateTransaction, { id: "t1", set: { amountCents: 1 } }),
    ).toMatchObject({
      ok: false,
      code: "invalid_input",
    });
    expect(await ledger.run(updateTransaction, { id: "nope", set: { notes: "x" } })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect((await ledger.changes(null, 1)).batches).toEqual([]);
  });

  it("refuses to write a table the change log does not track", async () => {
    const { ledger } = await changeFixture();
    const rogue: Command<null> = {
      ...updateTransaction,
      parse: () => ({ ok: true, value: null }),
      reads: () => [],
      plan: () => ({
        ok: true,
        plan: {
          ops: [{ kind: "delete", table: "plaid_items", key: { item_id: "x" } }],
          preview: [],
        },
      }),
    } as unknown as Command<null>;
    await expect(ledger.run(rogue, null)).rejects.toThrow("untracked table plaid_items");
  });

  it("is undone by the change log", async () => {
    const { ledger, expectUndoRestores } = await changeFixture();
    await expectUndoRestores(() =>
      ledger.run(updateTransaction, { id: "t2", set: { categoryId: "c1" } }),
    );
  });
});
