import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { racing } from "../../../test/changes/race.ts";
import { testD1 } from "../../../test/d1.ts";
import { changeRoutes } from "../../routes/changes.ts";
import { d1Ledger } from "../ledger.ts";
import { byKey, changeLog } from "./capture.ts";
import { changeBatch } from "./read.ts";

const NOW = () => "2030-01-15T00:00:00Z";

const PARENTS = [
  "INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('a1', 'demo', 'e1', 'Spare', 'Bank', 'cash', 'checking', 100, 'x')",
  "INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, notes, pending, reviewed) VALUES ('t1', 'a1', '2030-01-02', -100, 'Shop', 'SHOP', '', 0, 0), ('t2', 'a1', '2030-01-03', 100, 'Shop', 'SHOP', '', 0, 0)",
];

const raced = async (db: D1Database, edit: () => Promise<unknown>) => {
  const outcome = await d1Ledger(racing(db, edit), NOW).undoChange("b1", false);
  expect(outcome).toMatchObject({ kind: "stale", raced: true });
  expect(await changeBatch(db, "b1")).not.toHaveProperty("undoneBy");
};

const planned = async () => {
  const db = testD1();
  for (const sql of PARENTS) await db.prepare(sql).run();
  let n = 0;
  const ledger = d1Ledger(db, NOW, () => `id${++n}`);
  const notes = (id: string, value: string) => ledger.setOverride(id, { notes: value });
  const latest = async () => (await ledger.changes(null, 1)).batches[0]?.id ?? "";
  return { db, ledger, notes, latest };
};

const session = async (count: number) => {
  const t = await planned();
  for (let i = 0; i < count; i++) {
    await t.db
      .prepare(
        "INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, notes, pending, reviewed) VALUES (?, 'a1', '2030-01-02', -100, 'Shop', 'SHOP', '', 0, 0)",
      )
      .bind(`s${i}`)
      .run();
    await t.notes(`s${i}`, "mine");
  }
  await t.db.prepare("UPDATE change_batches SET session_id = 's'").run();
  return t;
};

describe("undo stops as a whole", () => {
  it("writes nothing when the last of twenty rows changed during a session undo", async () => {
    const t = await session(20);
    let before: unknown;
    const ledger = d1Ledger(
      racing(t.db, async () => {
        await t.notes("s0", "theirs");
        before = await dump(t.db);
      }),
      NOW,
    );
    expect(await ledger.undoSession("s")).toMatchObject({ kind: "stale", raced: true });
    expect(await dump(t.db)).toEqual(before);
  });

  it("writes nothing when one row changed during a group undo", async () => {
    const t = await planned();
    await t.notes("t1", "mine");
    const one = await t.latest();
    await t.notes("t2", "mine");
    const two = await t.latest();
    let before: unknown;
    const ledger = d1Ledger(
      racing(t.db, async () => {
        await t.notes("t2", "theirs");
        before = await dump(t.db);
      }),
      NOW,
    );
    expect(await ledger.undoGroup([one, two])).toMatchObject({ kind: "stale", raced: true });
    expect(await dump(t.db)).toEqual(before);
  });

  it.each(["change", "group", "session"])("undoes once on a double press, %s", async (kind) => {
    const t = await session(1);
    const id = await t.latest();
    const press = () =>
      kind === "change"
        ? t.ledger.undoChange(id, false)
        : kind === "group"
          ? t.ledger.undoGroup([id])
          : t.ledger.undoSession("s");
    const outcomes = await Promise.all([press(), press()]);
    expect(outcomes.map((o) => o.kind).sort()).toEqual(["done", "undone"]);
    expect((await t.ledger.changes(null, 9)).batches).toHaveLength(2);
  });

  it("does not call a session undone when only one of its changes was undone meanwhile", async () => {
    const t = await session(2);
    const id = await t.latest();
    const ledger = d1Ledger(
      racing(t.db, () => t.ledger.undoChange(id, false)),
      NOW,
    );
    expect(await ledger.undoSession("s")).toMatchObject({ kind: "stale", raced: true });
    expect((await t.ledger.undoSession("s")).kind).toBe("done");
  });

  it("answers stale when the write breaks a database rule", async () => {
    const t = await planned();
    await changeLog(t.db, { kind: "user" }, NOW).write(
      [byKey("categories", "c9")],
      [
        t.db.prepare(
          "INSERT INTO categories (id, name, grp, kind, rollover, emoji, disabled) VALUES ('c9', 'Nine', 'g', 'expense', 0, '', 0)",
        ),
      ],
      { id: "b1" },
    );
    const ledger = d1Ledger(
      racing(t.db, () => t.ledger.setBudgetLine("2030-01", "c9", 1)),
      NOW,
    );
    const res = await changeRoutes(() => ledger).request("/changes/b1/undo", {
      method: "POST",
    });
    expect(res.status).toBe(409);
  });

  it("keeps what a running bank sync wrote", async () => {
    const t = await planned();
    const stored = async () =>
      (await t.ledger.transactions({ from: "2030-01-01", to: "2030-01-31", limit: 9 })).find(
        (x) => x.id === "t1",
      );
    const log = changeLog(t.db, { kind: "user" }, NOW);
    await log.write(
      [byKey("transactions", "t1")],
      [t.db.prepare("UPDATE transactions SET amount_cents = -200 WHERE id = 't1'")],
      { id: "b1" },
    );
    const row = await stored();
    if (!row) throw new Error("no row");
    await raced(t.db, () => t.ledger.upsertTransactions([{ ...row, amountCents: -300 }]));
    expect((await stored())?.amountCents).toBe(-300);
  });

  it("skips a row edited mid-write when a bank rollback must finish", async () => {
    const t = await session(3);
    const ledger = d1Ledger(
      racing(t.db, () => t.notes("s2", "theirs")),
      NOW,
    );
    const outcome = await ledger.undoSession("s", { allowSync: true });
    expect(outcome.kind).toBe("done");
    const left = await t.db
      .prepare("SELECT transaction_id, notes FROM transaction_overrides")
      .all();
    expect(left.results).toEqual([{ transaction_id: "s2", notes: "theirs" }]);
  });

  it("stops a sync run undo instead of skipping the row", async () => {
    const t = await session(2);
    let before: unknown;
    const ledger = d1Ledger(
      racing(t.db, async () => {
        await t.notes("s1", "theirs");
        before = await dump(t.db);
      }),
      NOW,
    );
    const also = [t.db.prepare("INSERT INTO tags (id, name) VALUES ('also', 'also')")];
    const outcome = await ledger.undoSession("s", { allowSync: true, also });
    expect(outcome).toMatchObject({ kind: "stale", raced: true });
    expect(await dump(t.db)).toEqual(before);
  });

  it("says a row changed on the change, group and session routes", async () => {
    for (const path of ["change", "group", "session"]) {
      const t = await session(1);
      const id = await t.latest();
      const ledger = d1Ledger(
        racing(t.db, () => t.notes("s0", "theirs")),
        NOW,
      );
      const url =
        path === "change"
          ? `/changes/${id}/undo`
          : path === "group"
            ? "/changes/group/undo"
            : "/changes/sessions/s/undo";
      const res = await changeRoutes(() => ledger).request(url, {
        method: "POST",
        ...(path === "group" ? { body: JSON.stringify({ ids: [id] }) } : {}),
      });
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ error: "a row changed while this write ran" });
    }
  });
});
