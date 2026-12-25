import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../../../test/builders.ts";
import { SOME, writeFixture } from "../../../../test/mcp/write-fixture.ts";

const setup = async () => {
  const f = await writeFixture();
  const charge = { date: "2030-01-20", amountCents: -900, merchant: "Lantern Cafe" };
  const waiting = makeTransaction({ id: "waiting", pending: true, ...charge });
  await f.ledger.upsertTransactions([waiting]);
  const link = (args: Record<string, unknown>) =>
    f.call("link_transactions", { kind: "payback", payback_id: "t4", ...args });
  await link({ action: "link", charge_id: "waiting" });
  await f.ledger.upsertTransactions([makeTransaction({ id: "posted", ...charge })]);
  const shown = async () =>
    ((await f.ledger.snapshot("2030-01-01", "2030-12-31")).paybackLinks ?? []).map(
      (l) => l.chargeId,
    );
  return { f, link, shown };
};

describe("link_transactions after the waiting charge posted", () => {
  it("unlinks by the posted id", async () => {
    const { link, shown } = await setup();
    expect(await shown()).toEqual(["posted"]);
    expect(await link({ action: "unlink", charge_id: "posted" })).toMatchObject({ ok: true });
    expect(await shown()).toEqual([]);
  });

  it("knows the link is there already", async () => {
    const { f, link } = await setup();
    await link({ action: "link", charge_id: "posted" });
    const { results } = await f.db.prepare("SELECT id FROM payback_links").all();
    expect(results).toHaveLength(1);
  });

  it("asks before it moves the payback to another charge", async () => {
    const { link, shown } = await setup();
    expect(await link({ action: "link", charge_id: "t6" })).toMatchObject({ ok: false });
    expect(await link({ action: "link", charge_id: "t6", replace: true })).toMatchObject({
      ok: true,
    });
    expect(await shown()).toEqual(["t6"]);
  });
});

describe("link_transactions with a link on each copy", () => {
  const twoLinks = async () => {
    const ctx = await setup();
    await ctx.f.ledger.createPaybackLink("t6", "t5");
    const copy = { date: "2030-01-14", merchant: "Friend", amountCents: 2_500 };
    await ctx.f.ledger.upsertTransactions([makeTransaction({ id: "w4", pending: true, ...copy })]);
    await ctx.f.db
      .prepare("UPDATE payback_links SET payback_id = 'w4' WHERE charge_id = 'waiting'")
      .run();
    await ctx.f.db
      .prepare(
        "INSERT INTO payback_links (id, charge_id, payback_id, confirmed) VALUES ('new', 't6', 't4', 1)",
      )
      .run();
    return ctx;
  };

  it("unlinks both, so the hidden one does not come back", async () => {
    const { link, shown } = await twoLinks();
    expect(await link({ action: "unlink", charge_id: "t6" })).toMatchObject({ ok: true });
    expect(await shown()).toEqual(["t6"]);
  });

  it("moves a link from a waiting payback onto the posted one", async () => {
    const { f, link } = await setup();
    const copy = { date: "2030-01-14", merchant: "Friend", amountCents: 2_500 };
    await f.ledger.upsertTransactions([makeTransaction({ id: "w4", pending: true, ...copy })]);
    await f.db.prepare("UPDATE payback_links SET payback_id = 'w4'").run();
    expect(await link({ action: "link", charge_id: "t6" })).toMatchObject({
      ok: false,
      error: { details: { existing_charge_id: "posted" } },
    });
    expect(await link({ action: "link", charge_id: "t6", replace: true })).toMatchObject({
      ok: true,
    });
    const { results } = await f.db.prepare("SELECT charge_id, payback_id FROM payback_links").all();
    expect(results).toEqual([{ charge_id: "t6", payback_id: "t4" }]);
  });

  it("refuses a limited connection when the stored link reaches outside it", async () => {
    const { f, shown } = await setup();
    const copy = { date: "2030-01-14", merchant: "Friend", amountCents: 2_500 };
    await f.ledger.upsertTransactions([makeTransaction({ id: "w4", pending: true, ...copy })]);
    await f.db.prepare("UPDATE payback_links SET payback_id = 'w4'").run();
    await f.db
      .prepare("UPDATE transactions SET account_id = 'a2' WHERE id IN ('waiting', 'posted')")
      .run();
    const refused = await f.call(
      "link_transactions",
      { kind: "payback", action: "link", charge_id: "t6", payback_id: "t4", replace: true },
      SOME,
    );
    expect(refused).toMatchObject({ ok: false });
    expect(JSON.stringify(refused)).not.toContain("posted");
    expect(await shown()).toEqual(["posted"]);
  });
});
