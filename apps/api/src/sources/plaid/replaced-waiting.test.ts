import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { makeAccount } from "../../../test/builders.ts";
import { TOKEN_KEY } from "../../../test/plaid/fake.ts";
import { account, BOTH, LUMP, lumpWorld, NEW, NOW } from "../../../test/plaid/lump-world.ts";
import { plaidItems } from "./items.ts";
import { runPlaidSync } from "./source.ts";
import { tokenVault } from "./vault.ts";

type World = Awaited<ReturnType<typeof lumpWorld>>;

const ids = async (w: World) => (await w.ledger.accounts()).map((a) => a.id).sort();
const waiting = async (w: World) =>
  ((await (await w.send("/items")).json()) as { items: { waiting?: boolean }[] }).items[0]
    ?.waiting ?? false;
const sync = async (w: World) => {
  await plaidItems(w.db, await tokenVault(TOKEN_KEY)).requestSync("item-1", NOW.toISOString());
  expect((await runPlaidSync(w.env, w.deps))?.error).toBeUndefined();
};
const sends = async (w: World, i: number, dollars: number) => {
  Object.assign(w.listed[i] as object, account("roth", dollars));
  await sync(w);
};
const linked = async (whole = true) => {
  const w = await lumpWorld(null, whole);
  expect((await w.confirm({ matches: NEW })).status).toBe(202);
  return w;
};

describe("an investment account the bank has sent no balance for", () => {
  it("stays held while an imported investment is open", async () => {
    const w = await linked();
    expect(await ids(w)).toEqual([LUMP, "plaid:brokerage"]);
    await sync(w);
    expect(await ids(w)).toEqual([LUMP, "plaid:brokerage"]);
    expect(await waiting(w)).toBe(false);
  });

  it("asks again once the balance comes, and counts nowhere until answered", async () => {
    const w = await linked();
    await sends(w, 0, 6000);
    expect(await waiting(w)).toBe(true);
    expect(await ids(w)).toEqual([LUMP, "plaid:brokerage"]);
    const preview = (await (await w.send("/items/item-1/preview")).json()) as {
      accounts: { plaidAccount: string; cents: number }[];
      wholes: { id: string }[];
    };
    expect(preview.accounts).toMatchObject([{ plaidAccount: "plaid:roth", cents: 600_000 }]);
    expect(preview.wholes).toMatchObject([{ id: LUMP }]);
    const answer = { matches: { "plaid:roth": null }, parts: { "plaid:roth": LUMP } };
    expect((await w.confirm(answer)).status).toBe(202);
    expect(await ids(w)).toEqual([LUMP, "plaid:brokerage", "plaid:roth"]);
    expect(await w.lump()).toMatchObject({ balanceCents: 400_000 });
  });

  it("stays unanswered when the balance is gone again at the answer", async () => {
    const w = await linked();
    await sends(w, 0, 6000);
    Object.assign(w.listed[0] as object, account("roth", null));
    await w.confirm({ matches: { "plaid:roth": null } });
    expect(await ids(w)).toEqual([LUMP, "plaid:brokerage"]);
    await sends(w, 0, 6000);
    expect(await waiting(w)).toBe(true);
  });

  it("keeps each answer with its own account when the bank leaves one out", async () => {
    const w = await lumpWorld(null);
    Object.assign(w.listed[1] as object, account("brokerage", null));
    expect((await w.confirm({ matches: NEW })).status).toBe(202);
    Object.assign(w.listed[0] as object, account("roth", 6000));
    Object.assign(w.listed[1] as object, account("brokerage", 3000));
    await sync(w);
    await w.ledger.upsertAccounts([
      makeAccount({
        id: "monarch:other",
        source: "monarch",
        externalId: "other",
        type: "investment",
        name: "Other",
        balanceCents: 300_000,
      }),
    ]);
    w.listed.splice(1, 1);
    const said = await w.confirm({
      matches: { "plaid:brokerage": "monarch:other", "plaid:roth": null },
      parts: { "plaid:roth": LUMP },
    });
    expect(said.status).toBe(202);
    expect(await w.lump()).toMatchObject({ balanceCents: 400_000 });
  });

  it("links as before with no imported investment", async () => {
    const w = await linked(false);
    expect(await ids(w)).toEqual(["plaid:brokerage", "plaid:roth"]);
  });

  it("still refuses it as a part", async () => {
    const w = await lumpWorld(null);
    expect((await w.confirm({ matches: NEW, parts: BOTH })).status).toBe(409);
  });
});

describe("an investment account that appears after part of the imported one is replaced", () => {
  it("waits for the person", async () => {
    const w = await lumpWorld();
    await w.confirm({ matches: NEW, parts: { "plaid:roth": LUMP } });
    w.listed.push(account("rollover", 1000));
    await sync(w);
    expect(await ids(w)).not.toContain("plaid:rollover");
    expect(await waiting(w)).toBe(true);
  });
});
