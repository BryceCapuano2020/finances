import { mergeAccounts, moveAccountRefs } from "@finances/core";
import { describe, expect, it, vi } from "vitest";
import { POWER, scheduleFixture } from "../../test/schedule.ts";

const path = (id: string) => `/schedule/${encodeURIComponent(id)}`;

const added = async (entry: object = POWER) => {
  const f = await scheduleFixture();
  const { ids } = await f.add(entry);
  return { f, id: ids[0] as string };
};

const statuses = (answers: { status: number }[]) => answers.map((a) => a.status).sort();

describe("two schedule writes at once", () => {
  it("keeps both edits of different fields", async () => {
    const { f, id } = await added();
    const answers = await Promise.all([
      f.send("PATCH", path(id), { name: "Renamed" }),
      f.send("PATCH", path(id), { amountCents: -12_345 }),
    ]);
    expect(statuses(answers)).toEqual([200, 200]);
    expect(await f.stored()).toMatchObject([{ name: "Renamed", amountCents: -12_345 }]);
  });

  it("never brings a deleted entry back", async () => {
    const { f, id } = await added();
    const [gone, edit] = await Promise.all([
      f.send("DELETE", path(id)),
      f.send("PATCH", path(id), { name: "Zombie" }),
    ]);
    expect(gone.status).toBe(200);
    expect([404, 409]).toContain(edit.status);
    expect(await f.stored()).toEqual([]);
  });

  it("deletes once", async () => {
    const { f, id } = await added();
    const answers = await Promise.all([f.send("DELETE", path(id)), f.send("DELETE", path(id))]);
    expect(statuses(answers)).toEqual([200, 409]);
  });

  it("never confirms a deleted entry back", async () => {
    const { f, id } = await added();
    await Promise.all([
      f.send("DELETE", path(id)),
      f.send("POST", "/schedule/decide", { decisions: [{ id, decision: "confirm" }] }),
    ]);
    expect(await f.stored()).toEqual([]);
  });

  it("does not let an end date and a later first date cross", async () => {
    const { f, id } = await added();
    const answers = await Promise.all([
      f.send("PATCH", path(id), { anchor: "2030-06-05" }),
      f.send("POST", "/schedule/decide", {
        decisions: [{ id, decision: "end", endsOn: "2030-02-05" }],
      }),
    ]);
    expect(statuses(answers)).toEqual([200, 409]);
    const [stored] = await f.stored();
    expect(stored?.endsOn === null || (stored?.endsOn ?? "") >= (stored?.anchor ?? "")).toBe(true);
  });

  it("does not lose a turned down edit", async () => {
    const { f, id } = await added();
    const turnDown = (value: number) =>
      f.send("POST", "/schedule/decide", {
        decisions: [{ id, decision: "dismiss-edit", reason: "amount", value }],
      });
    const answers = await Promise.all([turnDown(-10_000), turnDown(-11_000)]);
    const [stored] = await f.stored();
    const kept = answers.filter((a) => a.status === 200).length;
    expect(stored?.dismissedEdits).toHaveLength(kept);
  });

  it("adds two entries", async () => {
    const f = await scheduleFixture();
    const add = (name: string) => f.send("POST", "/schedule", { entries: [{ ...POWER, name }] });
    expect(statuses(await Promise.all([add("One"), add("Two")]))).toEqual([200, 200]);
    expect(await f.stored()).toHaveLength(2);
  });

  it("keeps a confirm that races sync", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    const [suggestion] = await f.stored();
    const [confirm] = await Promise.all([
      f.send("POST", "/schedule/decide", {
        decisions: [{ id: suggestion?.id, decision: "confirm" }],
      }),
      f.suggest(),
    ]);
    expect(confirm.status).toBe(200);
    expect(await f.stored()).toMatchObject([{ state: "confirmed" }]);
  });

  it("keeps a category merge that races an edit of the name", async () => {
    const { f, id } = await added({ ...POWER, categoryId: "c1" });
    await Promise.all([
      f.send("POST", "/categories/c1/merge", { intoId: "c2" }),
      f.send("PATCH", path(id), { name: "Renamed" }),
    ]);
    expect(await f.stored()).toMatchObject([{ categoryId: "c2" }]);
  });

  it("never writes a category a merge is removing", async () => {
    const { f, id } = await added();
    await Promise.all([
      f.send("POST", "/categories/c1/merge", { intoId: "c2" }),
      f.send("PATCH", path(id), { categoryId: "c1" }),
    ]);
    expect((await f.stored())[0]?.categoryId).not.toBe("c1");
  });

  it("never moves an entry an account merge did not read", async () => {
    const { f, id } = await added({ ...POWER, accountId: "a2" });
    await Promise.all([
      f.ledger.run(mergeAccounts, {
        from_account: "a2",
        into_account: "a3",
        pairs: [],
        moved: [],
        flagged: [],
        left_in_from: 0,
        tied: 0,
        pair_ids: [],
        link_ids: [],
        schedule_ids: [id],
      }),
      f.send("PATCH", path(id), { accountId: "a4" }),
    ]);
    expect((await f.stored())[0]?.accountId).toBe("a4");
  });

  it("never moves an entry a link did not read", async () => {
    const { f, id } = await added({ ...POWER, accountId: "a2" });
    const batch = f.db.batch.bind(f.db);
    const spy = vi.spyOn(f.db, "batch").mockImplementationOnce(async (statements) => {
      spy.mockRestore();
      await f.send("PATCH", path(id), { accountId: "a4" });
      return batch(statements);
    });
    const moved = await f.ledger.run(moveAccountRefs, {
      moves: [{ from: "a2", to: "a3" }],
      rule_ids: [],
      filter_ids: [],
      schedule_ids: [id],
    });
    expect(moved).toMatchObject({ ok: false, code: "stale" });
    expect((await f.stored())[0]?.accountId).toBe("a4");
  });

  it("keeps one of two decisions on a suggestion whole", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    const [suggestion] = await f.stored();
    const decide = (decision: string) =>
      f.send("POST", "/schedule/decide", { decisions: [{ id: suggestion?.id, decision }] });
    const answers = await Promise.all([decide("confirm"), decide("dismiss")]);
    expect(statuses(answers)).toEqual([200, 200]);
    expect(["confirmed", "dismissed"]).toContain((await f.stored())[0]?.state);
  });

  it("adds an item once when a keyed tool call runs twice at once", async () => {
    const f = await scheduleFixture();
    const entries = [
      {
        kind: "bill",
        name: "City Power",
        amount_cents: -9_000,
        cadence: POWER.cadence,
        anchor: POWER.anchor,
      },
    ];
    await Promise.all([
      f.call("save_schedule_entry", { entries, idempotency_key: "k1" }),
      f.call("save_schedule_entry", { entries, idempotency_key: "k1" }),
    ]);
    expect(await f.stored()).toHaveLength(1);
  });
});

describe("turning down an amount", () => {
  it("refuses a sign the entry cannot have", async () => {
    const { f, id } = await added();
    const answer = await f.send("POST", "/schedule/decide", {
      decisions: [{ id, decision: "dismiss-edit", reason: "amount", value: 9_000 }],
    });
    expect(answer.status).toBe(400);
    expect((await f.stored())[0]?.dismissedEdits).toEqual([]);
  });
});

describe("undo after what an entry named is gone", () => {
  const categories = async (f: Awaited<ReturnType<typeof scheduleFixture>>) =>
    (await f.db.prepare("SELECT id FROM categories").all<{ id: string }>()).results.map(
      (r) => r.id,
    );

  it("lands a restored entry on the category that took over", async () => {
    const { f, id } = await added({ ...POWER, categoryId: "c1" });
    const del = await f.send("DELETE", path(id));
    await f.send("POST", "/categories/c1/merge", { intoId: "c2" });
    await f.send("POST", `/changes/${del.body.changeId}/undo`);
    expect(await categories(f)).not.toContain("c1");
    expect(await f.stored()).toMatchObject([{ categoryId: "c2" }]);
  });

  it("lands an undone edit on the category that took over", async () => {
    const { f, id } = await added({ ...POWER, categoryId: "c1" });
    const edit = await f.send("PATCH", path(id), { categoryId: null });
    await f.send("POST", "/categories/c1/merge", { intoId: "c2" });
    await f.send("POST", `/changes/${edit.body.changeId}/undo`);
    expect(await f.stored()).toMatchObject([{ categoryId: "c2" }]);
  });

  const link = (f: Awaited<ReturnType<typeof scheduleFixture>>, from: string, into: string) =>
    f.db
      .prepare(
        `INSERT INTO plaid_account_links (plaid_account_id, item_id, monarch_account_id, confirmed_at)
         VALUES (?, 'item', ?, '2030-01-01')`,
      )
      .bind(into, from)
      .run();

  it("lands a restored entry on the account that replaced its own", async () => {
    const f = await scheduleFixture();
    const open = (await f.db.prepare("SELECT id FROM accounts ORDER BY id").all<{ id: string }>())
      .results;
    const [from, into] = [open[0]?.id as string, open[1]?.id as string];
    const { ids } = await f.add({ ...POWER, accountId: from });
    const del = await f.send("DELETE", path(ids[0] as string));
    await link(f, from, into);
    await f.send("POST", `/changes/${del.body.changeId}/undo`);
    expect(await f.stored()).toMatchObject([{ accountId: into }]);
  });
});
