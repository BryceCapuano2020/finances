import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { account, BOTH, LUMP, lumpWorld, NEW } from "../../../test/plaid/lump-world.ts";

const PARTS = ["plaid:brokerage", "plaid:roth"];

const setup = async () => {
  const w = await lumpWorld();
  await w.ledger.createRule({
    criteria: { merchant: { op: "eq", value: "Kiosk" }, accountIds: [LUMP] },
    actions: { setCategoryId: "shopping" },
  });
  await w.ledger.createSavedFilter({ name: "Old", query: { accountIds: [LUMP] } });
  const named = async () => {
    const [rule] = await w.ledger.rules();
    const [filter] = await w.ledger.savedFilters();
    return [rule?.criteria.accountIds, filter?.query.accountIds].map((ids) =>
      [...(ids ?? [])].sort(),
    );
  };
  const mark = async (part: string) => {
    const done = await w.ledger.replaceAccount({
      account: LUMP,
      parts: [part],
      closes: false,
      on: "2030-11-10",
    });
    if (!done.ok) throw new Error(done.message);
    return done.plan.changeId ?? "";
  };
  return { ...w, named, mark };
};

const undoLink = (w: Awaited<ReturnType<typeof setup>>, item: string) =>
  w.send(`/runs/link:${item}/undo`, {});

const WHOLE = [[LUMP], [LUMP]];
const ALL = [LUMP, ...PARTS];

describe("rules and saved filters of a replaced account", () => {
  it("name every account that took over in the matching step, and come back with Undo", async () => {
    const w = await setup();
    expect((await w.confirm({ matches: NEW, parts: BOTH })).status).toBe(202);
    expect(await w.named()).toEqual([ALL, ALL]);
    expect((await undoLink(w, "item-1")).status).toBe(200);
    expect(await w.named()).toEqual(WHOLE);
  });

  it("add each account marked later, and give it up with that Undo", async () => {
    const w = await setup();
    await w.confirm({ matches: NEW });
    await w.mark("plaid:roth");
    const second = await w.mark("plaid:brokerage");
    expect(await w.named()).toEqual([ALL, ALL]);
    await w.ledger.undoChange(second, false);
    const one = [LUMP, "plaid:roth"];
    expect(await w.named()).toEqual([one, one]);
  });

  it("do not hold back undoing the link, and forget the accounts it removes", async () => {
    const w = await setup();
    await w.confirm({ matches: NEW });
    await w.mark("plaid:roth");
    expect((await undoLink(w, "item-1")).status).toBe(200);
    expect(await w.named()).toEqual(WHOLE);
  });

  it("forget parts marked both in the link and after it", async () => {
    const w = await setup();
    await w.confirm({ matches: NEW, parts: { "plaid:roth": LUMP } });
    await w.mark("plaid:brokerage");
    expect((await undoLink(w, "item-1")).status).toBe(200);
    expect(await w.named()).toEqual(WHOLE);
  });

  it("forget the accounts of both banks when the older link is undone first", async () => {
    const w = await setup();
    await w.confirm({ matches: NEW, parts: BOTH });
    await w.otherBank([account("third", 100)]);
    await w.send("/items/item-2/confirm", {
      matches: { "plaid:third": null },
      parts: { "plaid:third": LUMP },
    });
    expect((await undoLink(w, "item-1")).status).toBe(200);
    expect(await w.named()).toEqual([
      [LUMP, "plaid:third"],
      [LUMP, "plaid:third"],
    ]);
    expect((await undoLink(w, "item-2")).status).toBe(200);
    expect(await w.named()).toEqual(WHOLE);
  });
});
