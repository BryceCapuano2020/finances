import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../test/builders.ts";
import { scheduleFixture } from "../../test/schedule.ts";

type Fixture = Awaited<ReturnType<typeof scheduleFixture>>;

const household = async () => {
  const f = await scheduleFixture();
  await f.ledger.createSavedFilter({ name: "Only", query: { accountIds: ["a2"] } });
  await f.ledger.createSavedFilter({ name: "Both", query: { accountIds: ["a1", "a2"] } });
  await f.ledger.createSavedFilter({ name: "Other", query: { text: "kiosk" } });
  return f;
};

const filters = async (f: Fixture) =>
  Object.fromEntries(
    (await f.ledger.savedFilters()).map((s) => [s.name, [...(s.query.accountIds ?? [])].sort()]),
  );

const BEFORE = { Only: ["a2"], Both: ["a1", "a2"], Other: [] };

const merge = async (f: Fixture, extra: object = {}) => {
  const args = { from_account: "a2", into_account: "a1", idempotency_key: "m1", ...extra };
  const dry = await f.call("merge_accounts", { ...args, dry_run: true });
  if (!dry.ok) throw new Error(dry.error.message);
  expect(await filters(f)).toEqual(BEFORE);
  const { preview_handle } = dry.value as unknown as { preview_handle: string };
  const done = await f.call("merge_accounts", { ...args, preview_handle });
  if (!done.ok) throw new Error(done.error.message);
  return (done.value as unknown as { change_id: string }).change_id;
};

describe("saved filters follow merge_accounts", () => {
  it("names the account the rows moved to, and undoes", async () => {
    const f = await household();
    const change = await merge(f, { move_unpaired: true });
    expect(await filters(f)).toEqual({ Only: ["a1"], Both: ["a1"], Other: [] });
    const undone = await f.call("undo_change", { change_id: change });
    expect(undone.ok).toBe(true);
    expect(await filters(f)).toEqual(BEFORE);
  });

  it("names both accounts while rows are left behind", async () => {
    const f = await household();
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "stays", accountId: "a2", date: "2026-12-20", amountCents: -4321 }),
    ]);
    await merge(f, { move_unpaired: false });
    expect(await filters(f)).toEqual({ Only: ["a1", "a2"], Both: ["a1", "a2"], Other: [] });
  });

  it("refuses a limited connection when a filter reaches a hidden account", async () => {
    const f = await household();
    await f.ledger.createSavedFilter({ name: "Wide", query: { accountIds: ["a2", "a4"] } });
    const args = { from_account: "a2", into_account: "a1", idempotency_key: "m1", dry_run: true };
    const refused = await f.call("merge_accounts", args, { accountIds: ["a1", "a2"] });
    expect(refused).toMatchObject({ ok: false, error: { code: "account_not_allowed" } });
    expect(JSON.stringify(refused)).not.toContain("a4");
  });

  it("lets a limited connection merge when its filters stay inside", async () => {
    const f = await household();
    const args = { from_account: "a2", into_account: "a1", idempotency_key: "m1", dry_run: true };
    expect((await f.call("merge_accounts", args, { accountIds: ["a1", "a2"] })).ok).toBe(true);
  });
});

describe("an Except filter and merge_accounts", () => {
  const excepted = async (f: Fixture) =>
    (await f.ledger.savedFilters()).map((s) => s.query.exceptAccountIds);

  it("follows the account and comes back with Undo", async () => {
    const f = await scheduleFixture();
    await f.ledger.createSavedFilter({ name: "Except", query: { exceptAccountIds: ["a2"] } });
    const args = {
      from_account: "a2",
      into_account: "a1",
      move_unpaired: true,
      idempotency_key: "m1",
    };
    const dry = await f.call("merge_accounts", { ...args, dry_run: true });
    if (!dry.ok) throw new Error(dry.error.message);
    const { preview_handle } = dry.value as unknown as { preview_handle: string };
    const done = await f.call("merge_accounts", { ...args, preview_handle });
    if (!done.ok) throw new Error(done.error.message);
    expect(await excepted(f)).toEqual([["a1"]]);
    const { change_id } = done.value as unknown as { change_id: string };
    expect((await f.call("undo_change", { change_id })).ok).toBe(true);
    expect(await excepted(f)).toEqual([["a2"]]);
  });
});
