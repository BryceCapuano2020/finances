import { currentNetWorth } from "@finances/core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { assistant } from "../../test/mcp/bank.ts";
import { TOKEN_KEY } from "../../test/plaid/fake.ts";
import { account, BOTH, LUMP, lumpWorld, NEW, NOW } from "../../test/plaid/lump-world.ts";
import { plaidItems } from "../sources/plaid/items.ts";
import { runPlaidSync } from "../sources/plaid/source.ts";
import { tokenVault } from "../sources/plaid/vault.ts";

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

  it("refuses that was all while another bank has one unanswered, by its name", async () => {
    const { world, call } = await make();
    await world.otherBank([account("rollover", 1000)]);
    const out = await call("decide_bank_matches", decide({ parts: BOTH, finished: [LUMP] }));
    expect(out).toMatchObject({ ok: false });
    expect(JSON.stringify(out)).toContain("rollover at another bank");
    expect((await world.lump())?.balanceCents).toBe(1_000_000);
  });

  it("refuses a part that cannot be one", async () => {
    const { call } = await make();
    const out = await call("decide_bank_matches", decide({ parts: { "plaid:roth": "none" } }));
    expect(out).toMatchObject({ ok: false });
  });
});

const LATE = ["roth", "rollover", "annuity"];

const severalWaiting = async (dollars: number[]) => {
  const world = await lumpWorld(null);
  world.listed.push(account("rollover", null), account("annuity", null));
  expect((await world.confirm({ matches: { "plaid:brokerage": null } })).status).toBe(202);
  LATE.forEach((id, i) => {
    Object.assign(world.listed.find((a) => a.account_id === id) as object, {
      balances: account(id, dollars[i] as number).balances,
    });
  });
  await plaidItems(world.db, await tokenVault(TOKEN_KEY)).requestSync("item-1", NOW.toISOString());
  expect((await runPlaidSync(world.env, world.deps))?.error).toBeUndefined();
  const worth = async () => currentNetWorth(await world.ledger.accounts());
  return { worth, call: assistant(world.db, world.env, world.deps, NOW) };
};

const named = (value: unknown, word: string) =>
  Number(JSON.stringify(value).match(new RegExp(`${word} (-?\\d+)`))?.[1]);

describe("answering only some of several waiting accounts", () => {
  it("names the change net worth really takes, with or without what was seen", async () => {
    const answer = fc.constantFrom("skip", "new", "part");
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(...LATE.map(() => fc.integer({ min: 1, max: 20_000 }))),
        fc.tuple(...LATE.map(() => answer)).filter((a) => a.some((one) => one !== "skip")),
        fc.boolean(),
        async (dollars, answers, withSeen) => {
          const { worth, call } = await severalWaiting(dollars);
          const asked = LATE.flatMap((id, i) =>
            answers[i] === "skip" ? [] : [{ id: `plaid:${id}`, as: answers[i] }],
          );
          const args = decide({
            matches: Object.fromEntries(asked.map((a) => [a.id, null])),
            parts: Object.fromEntries(
              asked.flatMap((a) => (a.as === "part" ? [[a.id, LUMP]] : [])),
            ),
          });
          const dry = await call("decide_bank_matches", { ...args, dry_run: true });
          const seen = {
            now: named(dry.value, "now"),
            after: named(dry.value, "after"),
            left: named(dry.value, "left"),
          };
          const before = await worth();
          const said = await call("decide_bank_matches", withSeen ? { ...args, seen } : args);
          expect(said).toMatchObject({ ok: true });
          expect(named(dry.value, "difference")).toBe((await worth()) - before);
        },
      ),
      { numRuns: 25 },
    );
  }, 120_000);
});
