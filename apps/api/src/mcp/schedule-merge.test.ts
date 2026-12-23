import { describe, expect, it } from "vitest";
import { SOME } from "../../test/mcp/write-fixture.ts";
import { POWER, scheduleFixture } from "../../test/schedule.ts";
import { ledgerRoutes } from "../routes/ledger.ts";

type Fixture = Awaited<ReturnType<typeof scheduleFixture>>;

const notAllowed = { ok: false, error: { code: "account_not_allowed" } };

const done = async (f: Fixture, name: string, args: object, grant = {}) => {
  const out = await f.call(name, args, grant);
  if (!out.ok) throw new Error(JSON.stringify(out.error));
  return out.value as unknown as Record<string, any>;
};

const placed = async (f: Fixture) =>
  (await f.stored()).map((e) => [e.name, e.categoryId, e.accountId]).sort();

const household = async () => {
  const f = await scheduleFixture();
  await f.add(
    { ...POWER, categoryId: "c1", accountId: "a2" },
    { ...POWER, categoryId: "c2", accountId: "a1" },
    { ...POWER, name: "Water Works", categoryId: "c2" },
  );
  return f;
};

const BEFORE = [
  ["City Power", "c1", "a2"],
  ["City Power", "c2", "a1"],
  ["Water Works", "c2", null],
];

const mergeAccounts = async (f: Fixture, grant = {}) => {
  const args = { from_account: "a2", into_account: "a1", idempotency_key: "merge-1" };
  const dry = await f.call("merge_accounts", { ...args, dry_run: true }, grant);
  if (!dry.ok) return dry;
  const handle = (dry.value as unknown as { preview_handle: string }).preview_handle;
  return f.call("merge_accounts", { ...args, preview_handle: handle }, grant);
};

describe("schedule entries follow merges", () => {
  it("moves categories with the screen's merge, keeps equal entries, and undoes", async () => {
    const f = await household();
    const app = ledgerRoutes(() => f.ledger);
    const res = await app.request("/categories/c1/merge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ intoId: "c2" }),
    });
    expect(res.status).toBe(200);
    expect(await placed(f)).toEqual([
      ["City Power", "c2", "a1"],
      ["City Power", "c2", "a2"],
      ["Water Works", "c2", null],
    ]);
    const [batch] = await f.batches();
    await f.send("POST", `/changes/${batch?.id}/undo`);
    expect(await placed(f)).toEqual(BEFORE);
  });

  it("previews and moves categories with the tool, under one undo", async () => {
    const f = await household();
    const preview = await done(f, "merge_categories", { from: "c1", into: "c2", dry_run: true });
    expect(JSON.stringify(preview)).toContain("schedule:manual:");
    expect(await placed(f)).toEqual(BEFORE);
    const merged = await done(f, "merge_categories", { from: "c1", into: "c2" });
    expect((await placed(f)).map(([, category]) => category)).toEqual(["c2", "c2", "c2"]);
    await done(f, "undo_change", { change_id: merged.change_id });
    expect(await placed(f)).toEqual(BEFORE);
  });

  it("moves the account with merge_accounts and undoes", async () => {
    const f = await household();
    const merged = await mergeAccounts(f);
    if (!merged.ok) throw new Error(merged.error.message);
    expect((await placed(f)).map(([, , account]) => account)).toEqual(["a1", "a1", null]);
    const change = (merged.value as unknown as { change_id: string }).change_id;
    await done(f, "undo_change", { change_id: change });
    expect(await placed(f)).toEqual(BEFORE);
  });

  it("does not let a limited connection move an entry of a hidden account", async () => {
    const f = await household();
    expect(await mergeAccounts(f, SOME)).toMatchObject({ ok: false, error: { code: "not_found" } });
    const categories = await f.call("merge_categories", { from: "c1", into: "c2" }, SOME);
    expect(categories).toMatchObject(notAllowed);
    expect(await placed(f)).toEqual(BEFORE);
  });
});
