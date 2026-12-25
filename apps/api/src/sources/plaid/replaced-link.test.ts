import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { BOTH, LUMP, NEW, lumpWorld as setup } from "../../../test/plaid/lump-world.ts";

describe("replacing an imported account in the matching step", () => {
  it("offers it and waits for the person", async () => {
    const w = await setup();
    const preview = (await (await w.send("/items/item-1/preview")).json()) as {
      status: string;
      wholes: object[];
    };
    expect(preview.status).toBe("preview");
    expect(preview.wholes).toMatchObject([{ id: LUMP, name: "Old lump" }]);
  });

  it("shrinks it by the parts and keeps it open until told that was all", async () => {
    const w = await setup();
    expect((await w.confirm({ matches: NEW, parts: BOTH })).status).toBe(202);
    expect(await w.lump()).toMatchObject({ balanceCents: 100_000 });
    expect((await w.lump())?.closedOn).toBeUndefined();
  });

  it("closes it when that was all", async () => {
    const w = await setup();
    await w.confirm({ matches: NEW, parts: BOTH, finished: [LUMP] });
    expect((await w.lump())?.closedOn).toBe("2030-11-10");
  });

  it("closes it by itself when nothing is left", async () => {
    const w = await setup(8000);
    await w.confirm({ matches: NEW, parts: BOTH });
    expect((await w.lump())?.closedOn).toBe("2030-11-10");
  });

  it.each([
    ["an account that is matched too", { matches: { ...NEW, "plaid:roth": LUMP }, parts: BOTH }],
    ["an unknown account", { matches: NEW, parts: { "plaid:roth": "monarch:none" } }],
    ["a close with no part", { matches: NEW, finished: [LUMP] }],
  ])("refuses %s", async (_, body) => {
    const w = await setup();
    expect((await w.confirm(body)).status).toBe(409);
  });

  it("waits for a balance before an account can be part of it", async () => {
    const w = await setup(null);
    const preview = (await (await w.send("/items/item-1/preview")).json()) as {
      accounts: { balanceMissing?: boolean }[];
    };
    expect(preview.accounts.map((a) => Boolean(a.balanceMissing))).toEqual([true, false]);
    expect((await w.confirm({ matches: NEW, parts: BOTH })).status).toBe(409);
    expect((await w.confirm({ matches: NEW })).status).toBe(202);
    expect(await w.lump()).toMatchObject({ balanceCents: 1_000_000 });
  });
});

describe("undoing a link whose accounts were marked as parts later", () => {
  const linked = async () => {
    const w = await setup();
    await w.confirm({ matches: NEW });
    const mark = (part: string, closes = false) =>
      w.ledger.replaceAccount({ account: LUMP, parts: [part], closes, on: "2030-11-10" });
    await mark("plaid:roth");
    await mark("plaid:brokerage", true);
    const undo = () => w.send("/runs/link:item-1/undo", {});
    return { ...w, undo };
  };

  it("takes the parts back and leaves the imported account whole", async () => {
    const w = await linked();
    expect(await w.lump()).toMatchObject({ balanceCents: 100_000, closedOn: "2030-11-10" });
    expect((await w.undo()).status).toBe(200);
    expect(await w.lump()).toMatchObject({ balanceCents: 1_000_000 });
    expect((await w.lump())?.closedOn).toBeUndefined();
    expect((await w.ledger.accounts()).map((a) => a.id)).toEqual([LUMP]);
  });

  it("is still held back by an edit a person made", async () => {
    const w = await linked();
    await w.ledger.updateAccount("plaid:roth", { userName: "Mine" });
    expect((await w.undo()).status).toBe(409);
  });
});
