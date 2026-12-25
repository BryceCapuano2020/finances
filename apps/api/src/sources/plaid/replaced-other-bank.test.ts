import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { account, BOTH, LUMP, lumpWorld, NEW } from "../../../test/plaid/lump-world.ts";
import { type PlaidConfig, plaidConfig } from "./client.ts";
import { linkDeps } from "./held-actions.ts";
import type { PlaidItem } from "./items.ts";
import { startLink } from "./link-confirm.ts";
import { driveLink } from "./link-drive.ts";

type World = Awaited<ReturnType<typeof lumpWorld>>;

const ALL = { matches: NEW, parts: BOTH, finished: [LUMP] };

const awaiting = async (w: World) =>
  ((await (await w.send("/items/item-1/preview")).json()) as { awaiting: string[] }).awaiting;

const refused = async (w: World, body: object) => {
  const res = await w.confirm(body);
  return { status: res.status, ...((await res.json()) as { error?: string }) };
};

describe("That was all at one bank while another bank has an investment account", () => {
  it("is refused with its name while that account has no answer", async () => {
    const w = await lumpWorld();
    await w.otherBank([account("rollover", 1000)]);
    expect(await awaiting(w)).toEqual(["rollover"]);
    expect(await refused(w, ALL)).toMatchObject({
      status: 409,
      error: expect.stringContaining("rollover"),
    });
    expect(await w.lump()).toMatchObject({ balanceCents: 1_000_000 });
  });

  it("is refused while that account still waits at a linked bank", async () => {
    const w = await lumpWorld();
    await w.otherBank([account("rollover", null)], "live");
    await w.db
      .prepare(
        `INSERT INTO plaid_held_accounts (account_id, item_id, held_at, no_balance, waiting_name)
         VALUES ('plaid:rollover', 'item-2', '2030-11-09T00:00:00Z', 1, 'rollover')`,
      )
      .run();
    expect(await refused(w, ALL)).toMatchObject({
      status: 409,
      error: expect.stringContaining("rollover"),
    });
  });

  it.each([1, 2])("is refused while the other bank is %i steps into linking", async (steps) => {
    const w = await lumpWorld();
    await w.otherBank([account("rollover", 1000)]);
    const at = linkDeps(w.env, w.deps, (await plaidConfig(w.env, w.deps)) as PlaidConfig);
    const other = (await at.items.get("item-2")) as PlaidItem;
    await startLink(at, other, {
      matches: { "plaid:rollover": null },
      parts: { "plaid:rollover": LUMP },
    });
    for (let i = 0; i < steps; i++) await driveLink(at, "item-2", 0);
    expect(await refused(w, ALL)).toMatchObject({
      status: 409,
      error: expect.stringContaining("rollover"),
    });
  });

  it("goes through once that account is answered and here", async () => {
    const w = await lumpWorld();
    await w.otherBank([account("rollover", 1000)]);
    expect(
      (await w.send("/items/item-2/confirm", { matches: { "plaid:rollover": null } })).status,
    ).toBeLessThan(300);
    expect(await awaiting(w)).toEqual([]);
    expect((await w.confirm(ALL)).status).toBe(202);
  });

  it("goes through when the other bank has no investment account", async () => {
    const w = await lumpWorld();
    await w.otherBank([{ ...account("checking", 50), type: "depository", subtype: "checking" }]);
    expect(await awaiting(w)).toEqual([]);
    expect((await w.confirm(ALL)).status).toBe(202);
  });

  it("lets a close match through", async () => {
    const w = await lumpWorld(9800);
    await w.otherBank([account("rollover", 1000)]);
    const said = await w.confirm({
      matches: NEW,
      parts: { "plaid:roth": LUMP },
      finished: [LUMP],
    });
    expect(said.status).toBe(202);
  });

  it("takes More to come while that account has no answer", async () => {
    const w = await lumpWorld();
    await w.otherBank([account("rollover", 1000)]);
    expect((await w.confirm({ matches: NEW, parts: BOTH })).status).toBe(202);
  });
});
