import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { assistant } from "../../test/mcp/bank.ts";
import { BOTH, LUMP, lumpWorld, NEW, NOW } from "../../test/plaid/lump-world.ts";

const make = async () => {
  const world = await lumpWorld();
  return { world, call: assistant(world.db, world.env, world.deps, NOW) };
};

const decide = (more: object) => ({
  connection: "item-1",
  action: "confirm",
  matches: NEW,
  ...more,
});

describe("saying by assistant that accounts replace an imported one", () => {
  it("reads the imported account with what is left of it", async () => {
    const { call } = await make();
    const out = await call("get_bank_matches", { connection: "item-1" });
    expect(out.value).toMatchObject({
      net_worth_cents: 1_000_000,
      imported_accounts: [
        { id: LUMP, name: "Old lump", balance_cents: 1_000_000, left_cents: 1_000_000 },
      ],
      accounts: [{ cents: 600_000 }, { cents: 300_000 }],
    });
  });

  it("says what a dry run would leave", async () => {
    const { world, call } = await make();
    const out = await call("decide_bank_matches", { ...decide({ parts: BOTH }), dry_run: true });
    expect(JSON.stringify(out.value)).toContain('"after":100000');
    expect(JSON.stringify(out.value)).toContain("now 1000000, after 1000000");
    expect((await world.lump())?.balanceCents).toBe(1_000_000);
  });

  it.each([
    ["more to come", [], 100_000, undefined],
    ["that was all", [LUMP], 100_000, "2030-11-10"],
  ])("takes %s", async (_, finished, left, closedOn) => {
    const { world, call } = await make();
    const out = await call("decide_bank_matches", decide({ parts: BOTH, finished }));
    expect(out).toMatchObject({ ok: true });
    expect((await world.lump())?.balanceCents).toBe(left);
    expect((await world.lump())?.closedOn).toBe(closedOn);
  });

  it("refuses a part that cannot be one", async () => {
    const { call } = await make();
    const out = await call("decide_bank_matches", decide({ parts: { "plaid:roth": "none" } }));
    expect(out).toMatchObject({ ok: false });
  });
});
