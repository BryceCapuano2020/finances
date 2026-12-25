import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../../../test/builders.ts";
import { SOME, writeFixture } from "../../../../test/mcp/write-fixture.ts";
import { ledgerRoutes } from "../../../routes/ledger.ts";

const charge = { date: "2030-01-20", amountCents: -6_000, merchant: "Lantern Cafe" };

const setup = async () => {
  const f = await writeFixture();
  await f.ledger.upsertTransactions([
    makeTransaction({ id: "waiting", pending: true, ...charge }),
    makeTransaction({ id: "posted", ...charge }),
  ]);
  await f.ledger.createPaybackLink("waiting", "t4");
  const links = async () =>
    (await f.db.prepare("SELECT charge_id, payback_id FROM payback_links").all()).results;
  return { f, links };
};

describe("a payback link stored on the waiting copy", () => {
  it("makes delete ask first, then goes with the row", async () => {
    const { f, links } = await setup();
    expect(await f.call("delete_transactions", { ids: ["posted"] })).toMatchObject({
      ok: false,
      error: { code: "linked_row" },
    });
    expect(await f.call("delete_transactions", { ids: ["posted"], unlink: true })).toMatchObject({
      ok: true,
    });
    expect(await links()).toEqual([]);
  });

  it("moves to the bank row when the posted charge is merged", async () => {
    const { f, links } = await setup();
    await f.ledger.upsertTransactions([makeTransaction({ id: "plaid:bank", ...charge })]);
    const merged = await f.call("merge_transactions", {
      pairs: [{ keep_id: "plaid:bank", remove_id: "posted" }],
    });
    expect(merged).toMatchObject({ ok: true });
    expect(await links()).toEqual([{ charge_id: "plaid:bank", payback_id: "t4" }]);
  });
});

describe("guards around a stored copy", () => {
  it("takes no list of waiting copies from a caller", async () => {
    const { f, links } = await setup();
    await f.ledger.upsertTransactions([makeTransaction({ id: "plaid:bank", ...charge })]);
    const called = await f.call("merge_transactions", {
      pairs: [{ keep_id: "plaid:bank", remove_id: "posted" }],
      waiting: [{ from: "t4", to: "plaid:bank" }],
    });
    expect(called).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await links()).toEqual([{ charge_id: "waiting", payback_id: "t4" }]);
  });

  it.each([
    ["delete_transactions", { ids: ["posted"], unlink: true }],
    ["merge_transactions", { pairs: [{ keep_id: "plaid:bank", remove_id: "posted" }] }],
  ])("refuses a limited %s when the stored link reaches outside", async (tool, args) => {
    const { f, links } = await setup();
    if (tool === "merge_transactions")
      await f.ledger.upsertTransactions([makeTransaction({ id: "plaid:bank", ...charge })]);
    await f.db.prepare("UPDATE payback_links SET payback_id = 't5'").run();
    expect(await f.call(tool, args, SOME)).toMatchObject({ ok: false });
    expect(await links()).toEqual([{ charge_id: "waiting", payback_id: "t5" }]);
  });
});

describe("linking a payback to the same charge twice", () => {
  it("can be undone", async () => {
    const f = await writeFixture();
    const app = ledgerRoutes(() => f.ledger);
    const link = () =>
      app.request("/payback-links", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chargeId: "t6", paybackId: "t4" }),
      });
    const first = await (await link()).json();
    expect(await (await link()).json()).toEqual(first);
    const [latest] = await f.batches();
    const undone = await f.call("undo_change", { change_id: latest?.id });
    expect(undone).toMatchObject({ ok: true });
  });
});
